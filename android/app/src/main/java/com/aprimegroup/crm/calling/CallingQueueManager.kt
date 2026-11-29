package com.aprimegroup.crm.calling

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URLEncoder
import java.net.URL
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class CallingQueueManager(
    private val context: Context,
    private val baseUrl: String,
    private val deviceId: String,
    private val tokenProvider: () -> String
) {

    companion object {
        private const val TAG = "CallingQueueManager"

        private const val QUEUE_API = "/api/device/call-queue"
        private const val CLAIM_API = "/api/device/claim-lead"
        private const val RENEW_API = "/api/device/renew-lead-claim"
        private const val RELEASE_API = "/api/device/release-lead"
        private const val STATE_API = "/api/device/call-state"
        private const val LOG_API = "/api/device/call-log"
    }

    private val executor: ExecutorService =
        Executors.newSingleThreadExecutor()

    data class Lead(
        val id: String,
        val name: String,
        val phone: String,
        val status: String = "pending"
    )

    data class ApiResult(
        val success: Boolean,
        val message: String,
        val data: JSONObject? = null
    )

    interface Callback {
        fun onSuccess(data: JSONObject)
        fun onError(message: String)
    }

    private fun request(
        method: String,
        endpoint: String,
        body: JSONObject? = null
    ): ApiResult {

        var connection: HttpURLConnection? = null

        return try {
            val url = URL(baseUrl.trimEnd('/') + endpoint)

            connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = method
                connectTimeout = 15000
                readTimeout = 15000
                setRequestProperty("Accept", "application/json")
                setRequestProperty(
                    "Authorization",
                    "Bearer ${tokenProvider()}"
                )

                if (body != null) {
                    doOutput = true
                    setRequestProperty(
                        "Content-Type",
                        "application/json"
                    )
                }
            }

            if (body != null) {
                connection.outputStream.use { output ->
                    output.write(body.toString().toByteArray(Charsets.UTF_8))
                }
            }

            val statusCode = connection.responseCode

            val stream = if (statusCode in 200..299) {
                connection.inputStream
            } else {
                connection.errorStream
            }

            val responseText = stream?.use { input ->
                BufferedReader(
                    InputStreamReader(input, Charsets.UTF_8)
                ).readText()
            } ?: "{}"

            val response = JSONObject(responseText)

            ApiResult(
                success = statusCode in 200..299 &&
                    response.optBoolean("success", false),
                message = response.optString(
                    "message",
                    "Request failed."
                ),
                data = response.optJSONObject("data")
            )

        } catch (exception: Exception) {
            Log.e(TAG, "API request failed", exception)

            ApiResult(
                success = false,
                message = exception.message ?: "Network error."
            )
        } finally {
            connection?.disconnect()
        }
    }

    private fun postBody(
        leadId: String,
        extra: JSONObject = JSONObject()
    ): JSONObject {
        return extra.apply {
            put("deviceId", deviceId)
            put("leadId", leadId)
        }
    }

    fun fetchNextLead(callback: Callback) {
        executor.execute {
            val encodedId = URLEncoder.encode(
                deviceId,
                "UTF-8"
            )

            val result = request(
                "GET",
                "$QUEUE_API?deviceId=$encodedId"
            )

            if (result.success && result.data != null) {
                callback.onSuccess(result.data)
            } else {
                callback.onError(result.message)
            }
        }
    }

    fun claimLead(
        leadId: String,
        callback: Callback
    ) {
        executor.execute {
            val result = request(
                "POST",
                CLAIM_API,
                postBody(leadId)
            )

            if (result.success && result.data != null) {
                callback.onSuccess(result.data)
            } else {
                callback.onError(result.message)
            }
        }
    }

    fun renewClaim(
        leadId: String,
        callback: Callback
    ) {
        executor.execute {
            val result = request(
                "POST",
                RENEW_API,
                postBody(leadId)
            )

            if (result.success && result.data != null) {
                callback.onSuccess(result.data)
            } else {
                callback.onError(result.message)
            }
        }
    }

    fun updateCallState(
        leadId: String,
        state: String,
        callback: Callback
    ) {
        val allowedStates = setOf(
            "dialing",
            "ringing",
            "connected",
            "ended",
            "failed",
            "cancelled"
        )

        if (state !in allowedStates) {
            callback.onError("Invalid call state.")
            return
        }

        executor.execute {
            val body = postBody(
                leadId,
                JSONObject().put("state", state)
            )

            val result = request(
                "POST",
                STATE_API,
                body
            )

            if (result.success && result.data != null) {
                callback.onSuccess(result.data)
            } else {
                callback.onError(result.message)
            }
        }
    }

    fun releaseLead(
        leadId: String,
        reason: String,
        callback: Callback
    ) {
        val allowedReasons = setOf(
            "call_completed",
            "call_cancelled",
            "call_failed",
            "user_skipped",
            "permission_denied",
            "app_stopped"
        )

        if (reason !in allowedReasons) {
            callback.onError("Invalid release reason.")
            return
        }

        executor.execute {
            val body = postBody(
                leadId,
                JSONObject().put("reason", reason)
            )

            val result = request(
                "POST",
                RELEASE_API,
                body
            )

            if (result.success && result.data != null) {
                callback.onSuccess(result.data)
            } else {
                callback.onError(result.message)
            }
        }
    }

    fun logCall(
        leadId: String,
        outcome: String,
        durationSeconds: Int,
        notes: String,
        callback: Callback
    ) {
        val body = postBody(
            leadId,
            JSONObject()
                .put("outcome", outcome)
                .put("durationSeconds", durationSeconds.coerceAtLeast(0))
                .put("notes", notes.take(1000))
        )

        executor.execute {
            val result = request(
                "POST",
                LOG_API,
                body
            )

            if (result.success && result.data != null) {
                callback.onSuccess(result.data)
            } else {
                callback.onError(result.message)
            }
        }
    }

    /**
     * Opens the Android dialer with the selected lead's number.
     * The user must initiate the call from the dialer.
     */
    fun openDialer(phoneNumber: String): Boolean {
        val phone = phoneNumber.trim()

        if (phone.isBlank()) return false

        return try {
            val intent = Intent(
                Intent.ACTION_DIAL,
                Uri.parse("tel:${Uri.encode(phone)}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            context.startActivity(intent)
            true
        } catch (exception: Exception) {
            Log.e(TAG, "Unable to open dialer", exception)
            false
        }
    }

    fun shutdown() {
        executor.shutdown()
    }
}
