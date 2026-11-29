package com.aprimegroup.crm.calling

import android.util.Log

class CallResultManager(
    private val queueManager: CallingQueueManager
) {

    companion object {
        private const val TAG = "PrimeCallResultManager"
    }

    enum class Outcome(val apiValue: String) {
        CONNECTED("connected"),
        NO_ANSWER("no_answer"),
        BUSY("busy"),
        SWITCHED_OFF("switched_off"),
        INVALID_NUMBER("invalid_number"),
        CALLBACK_REQUESTED("callback_requested"),
        NOT_INTERESTED("not_interested")
    }

    data class CallResult(
        val leadId: String,
        val outcome: Outcome,
        val durationSeconds: Int = 0,
        val notes: String = ""
    )

    interface ResultCallback {
        fun onSuccess(message: String)
        fun onError(message: String)
    }

    private var isSaving = false

    /**
     * Save call outcome to CRM, update call state,
     * and release the claimed lead.
     */
    @Synchronized
    fun saveResult(
        result: CallResult,
        callback: ResultCallback
    ) {

        if (isSaving) {
            callback.onError("Another call result is being saved.")
            return
        }

        if (result.leadId.isBlank()) {
            callback.onError("Lead ID is required.")
            return
        }

        if (result.durationSeconds < 0) {
            callback.onError("Invalid call duration.")
            return
        }

        isSaving = true

        queueManager.logCall(
            leadId = result.leadId,
            outcome = result.outcome.apiValue,
            durationSeconds = result.durationSeconds,
            notes = result.notes.trim().take(1000),
            callback = object : CallingQueueManager.Callback {

                override fun onSuccess(
                    data: org.json.JSONObject
                ) {
                    updateStateAndRelease(
                        result.leadId,
                        callback
                    )
                }

                override fun onError(message: String) {
                    Log.e(TAG, "Call result save failed: $message")

                    finishWithError(
                        callback,
                        message
                    )
                }
            }
        )
    }

    /**
     * Update the final call state and release the lead.
     */
    private fun updateStateAndRelease(
        leadId: String,
        callback: ResultCallback
    ) {

        queueManager.updateCallState(
            leadId,
            "ended",
            object : CallingQueueManager.Callback {

                override fun onSuccess(
                    data: org.json.JSONObject
                ) {
                    releaseClaim(leadId, callback)
                }

                override fun onError(message: String) {
                    Log.e(TAG, "Call state update failed: $message")

                    // Still try to release the claim.
                    releaseClaim(leadId, callback)
                }
            }
        )
    }

    /**
     * Release the lead after saving the result.
     */
    private fun releaseClaim(
        leadId: String,
        callback: ResultCallback
    ) {

        queueManager.releaseLead(
            leadId,
            "call_completed",
            object : CallingQueueManager.Callback {

                override fun onSuccess(
                    data: org.json.JSONObject
                ) {
                    synchronized(this@CallResultManager) {
                        isSaving = false
                    }

                    callback.onSuccess(
                        "Call result saved and lead released successfully."
                    )
                }

                override fun onError(message: String) {
                    Log.e(TAG, "Lead release failed: $message")

                    finishWithError(
                        callback,
                        "Call result was saved, but lead release failed: $message"
                    )
                }
            }
        )
    }

    /**
     * Release the saving lock and notify the caller.
     */
    private fun finishWithError(
        callback: ResultCallback,
        message: String
    ) {
        synchronized(this) {
            isSaving = false
        }

        callback.onError(message)
    }

    fun isBusy(): Boolean {
        return synchronized(this) {
            isSaving
        }
    }
}
