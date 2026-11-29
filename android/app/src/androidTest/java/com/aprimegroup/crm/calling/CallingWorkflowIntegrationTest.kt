package com.aprimegroup.crm.calling

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class CallingWorkflowIntegrationTest {

    private lateinit var server: MockWebServer
    private lateinit var queueManager: CallingQueueManager

    private val testDeviceId = "test-device-123"
    private val testLeadId = "test-lead-456"
    private val testToken = "test-device-token"

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()

        val context = ApplicationProvider
            .getApplicationContext<Context>()

        queueManager = CallingQueueManager(
            context = context,
            baseUrl = server.url("/").toString().trimEnd('/'),
            deviceId = testDeviceId,
            tokenProvider = { testToken }
        )
    }

    @After
    fun tearDown() {
        queueManager.shutdown()
        server.shutdown()
    }

    private fun successResponse(): MockResponse {
        return MockResponse()
            .setResponseCode(200)
            .setHeader("Content-Type", "application/json")
            .setBody(
                """
                {
                  "success": true,
                  "message": "Request successful",
                  "data": {
                    "leadId": "$testLeadId",
                    "status": "success"
                  }
                }
                """.trimIndent()
            )
    }

    private fun enqueueSuccessResponses(count: Int) {
        repeat(count) {
            server.enqueue(successResponse())
        }
    }

    private fun awaitQueueResult(
        action: (CallingQueueManager.Callback) -> Unit
    ): JSONObject {
        val latch = CountDownLatch(1)

        var response: JSONObject? = null
        var error: String? = null

        action(object : CallingQueueManager.Callback {

            override fun onSuccess(data: JSONObject) {
                response = data
                latch.countDown()
            }

            override fun onError(message: String) {
                error = message
                latch.countDown()
            }
        })

        assertTrue(
            "API callback timed out",
            latch.await(10, TimeUnit.SECONDS)
        )

        assertNull("API request failed: $error", error)
        assertNotNull("API returned no data", response)

        return response!!
    }

    private fun awaitResultSave(
        manager: CallResultManager,
        result: CallResultManager.CallResult
    ) {
        val latch = CountDownLatch(1)

        var successMessage: String? = null
        var errorMessage: String? = null

        manager.saveResult(
            result,
            object : CallResultManager.ResultCallback {

                override fun onSuccess(message: String) {
                    successMessage = message
                    latch.countDown()
                }

                override fun onError(message: String) {
                    errorMessage = message
                    latch.countDown()
                }
            }
        )

        assertTrue(
            "Call result callback timed out",
            latch.await(15, TimeUnit.SECONDS)
        )

        assertNull(
            "Call result failed: $errorMessage",
            errorMessage
        )

        assertNotNull(successMessage)
    }

    private fun takeRequest(): RecordedRequest {
        val request = server.takeRequest(
            5,
            TimeUnit.SECONDS
        )

        assertNotNull("Expected API request was not received", request)
        return request!!
    }

    private fun assertDeviceAuthorization(
        request: RecordedRequest
    ) {
        assertEquals(
            "Bearer $testToken",
            request.getHeader("Authorization")
        )
    }

    @Test
    fun claimLead_sendsDeviceAndLeadIdentifiers() {

        enqueueSuccessResponses(1)

        awaitQueueResult { callback ->
            queueManager.claimLead(testLeadId, callback)
        }

        val request = takeRequest()

        assertEquals("POST", request.method)
        assertEquals("/api/device/claim-lead", request.path)
        assertDeviceAuthorization(request)

        val body = JSONObject(request.body.readUtf8())

        assertEquals(testDeviceId, body.getString("deviceId"))
        assertEquals(testLeadId, body.getString("leadId"))
    }

    @Test
    fun callStateUpdates_sendExpectedStates() {

        enqueueSuccessResponses(3)

        val states = listOf(
            "dialing",
            "connected",
            "ended"
        )

        states.forEach { state ->

            awaitQueueResult { callback ->
                queueManager.updateCallState(
                    testLeadId,
                    state,
                    callback
                )
            }
        }

        states.forEach { expectedState ->

            val request = takeRequest()

            assertEquals("POST", request.method)
            assertEquals("/api/device/call-state", request.path)
            assertDeviceAuthorization(request)

            val body = JSONObject(request.body.readUtf8())

            assertEquals(
                testDeviceId,
                body.getString("deviceId")
            )

            assertEquals(
                testLeadId,
                body.getString("leadId")
            )

            assertEquals(
                expectedState,
                body.getString("state")
            )
        }
    }

    @Test
    fun submitResult_logsCallAndReleasesClaim() {

        // Expected order:
        // 1. POST call-log
        // 2. POST call-state (ended)
        // 3. POST release-lead

        enqueueSuccessResponses(3)

        val resultManager = CallResultManager(queueManager)

        val result = CallResultManager.CallResult(
            leadId = testLeadId,
            outcome = CallResultManager.Outcome.CONNECTED,
            durationSeconds = 125,
            notes = "Customer requested a callback."
        )

        awaitResultSave(resultManager, result)

        // Verify call result submission.
        val logRequest = takeRequest()

        assertEquals("POST", logRequest.method)
        assertEquals("/api/device/call-log", logRequest.path)
        assertDeviceAuthorization(logRequest)

        val logBody = JSONObject(logRequest.body.readUtf8())

        assertEquals(
            testDeviceId,
            logBody.getString("deviceId")
        )

        assertEquals(
            testLeadId,
            logBody.getString("leadId")
        )

        assertEquals(
            "connected",
            logBody.getString("outcome")
        )

        assertEquals(
            125,
            logBody.getInt("durationSeconds")
        )

        assertEquals(
            "Customer requested a callback.",
            logBody.getString("notes")
        )

        // Verify final call-state update.
        val stateRequest = takeRequest()

        assertEquals(
            "/api/device/call-state",
            stateRequest.path
        )

        val stateBody = JSONObject(stateRequest.body.readUtf8())

        assertEquals("ended", stateBody.getString("state"))
        assertEquals(testLeadId, stateBody.getString("leadId"))

        // Verify claim release.
        val releaseRequest = takeRequest()

        assertEquals("POST", releaseRequest.method)
        assertEquals(
            "/api/device/release-lead",
            releaseRequest.path
        )

        assertDeviceAuthorization(releaseRequest)

        val releaseBody = JSONObject(
            releaseRequest.body.readUtf8()
        )

        assertEquals(
            testDeviceId,
            releaseBody.getString("deviceId")
        )

        assertEquals(
            testLeadId,
            releaseBody.getString("leadId")
        )

        assertEquals(
            "call_completed",
            releaseBody.getString("reason")
        )
    }

    @Test
    fun completeWorkflow_claimUpdateSubmitAndRelease() {

        // Claim + dialing + connected + call log
        // + ended + release = 6 API requests.

        enqueueSuccessResponses(6)

        // Step 1: Claim lead.
        awaitQueueResult { callback ->
            queueManager.claimLead(testLeadId, callback)
        }

        val claimRequest = takeRequest()

        assertEquals(
            "/api/device/claim-lead",
            claimRequest.path
        )

        assertDeviceAuthorization(claimRequest)

        // Step 2: Update dialing state.
        awaitQueueResult { callback ->
            queueManager.updateCallState(
                testLeadId,
                "dialing",
                callback
            )
        }

        val dialingRequest = takeRequest()

        assertEquals(
            "dialing",
            JSONObject(
                dialingRequest.body.readUtf8()
            ).getString("state")
        )

        // Step 3: Update connected state.
        awaitQueueResult { callback ->
            queueManager.updateCallState(
                testLeadId,
                "connected",
                callback
            )
        }

        val connectedRequest = takeRequest()

        assertEquals(
            "connected",
            JSONObject(
                connectedRequest.body.readUtf8()
            ).getString("state")
        )

        // Step 4, 5 and 6:
        // Submit result, update ended state, release claim.
        val resultManager = CallResultManager(queueManager)

        awaitResultSave(
            resultManager,
            CallResultManager.CallResult(
                leadId = testLeadId,
                outcome = CallResultManager.Outcome.CONNECTED,
                durationSeconds = 90,
                notes = "Integration test call"
            )
        )

        val logRequest = takeRequest()
        val endedRequest = takeRequest()
        val releaseRequest = takeRequest()

        assertEquals(
            "/api/device/call-log",
            logRequest.path
        )

        assertEquals(
            "/api/device/call-state",
            endedRequest.path
        )

        assertEquals(
            "ended",
            JSONObject(
                endedRequest.body.readUtf8()
            ).getString("state")
        )

        assertEquals(
            "/api/device/release-lead",
            releaseRequest.path
        )

        assertEquals(
            "call_completed",
            JSONObject(
                releaseRequest.body.readUtf8()
            ).getString("reason")
        )
    }
}
