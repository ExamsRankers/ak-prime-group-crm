package com.aprimegroup.crm.calling

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import android.util.Log
import androidx.core.content.ContextCompat

class CallStateHandler(
    context: Context,
    private val queueManager: CallingQueueManager
) {

    companion object {
        private const val TAG = "PrimeCallStateHandler"
    }

    interface Listener {
        fun onCallConnected()
        fun onCallEnded()
        fun onCallRinging()
        fun onMonitoringError(message: String)
    }

    private val appContext = context.applicationContext

    private val telephonyManager =
        appContext.getSystemService(
            Context.TELEPHONY_SERVICE
        ) as TelephonyManager

    private var activeLeadId: String? = null
    private var listener: Listener? = null

    private var isMonitoring = false
    private var wasOffHook = false
    private var lastReportedState = ""

    private var modernCallback: TelephonyCallback? = null

    @Suppress("DEPRECATION")
    private var legacyListener: PhoneStateListener? = null

    fun setListener(listener: Listener?) {
        this.listener = listener
    }

    fun attachLead(leadId: String) {
        activeLeadId = leadId
        wasOffHook = false
        lastReportedState = ""
    }

    fun startMonitoring(): Boolean {

        if (isMonitoring) return true

        val hasPermission =
            ContextCompat.checkSelfPermission(
                appContext,
                Manifest.permission.READ_PHONE_STATE
            ) == PackageManager.PERMISSION_GRANTED

        if (!hasPermission) {
            listener?.onMonitoringError(
                "READ_PHONE_STATE permission is required."
            )
            return false
        }

        return try {

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                startModernMonitoring()
            } else {
                startLegacyMonitoring()
            }

            isMonitoring = true
            true

        } catch (exception: SecurityException) {
            Log.e(TAG, "Phone state permission error", exception)

            listener?.onMonitoringError(
                "Phone state permission was denied."
            )

            false

        } catch (exception: Exception) {
            Log.e(TAG, "Unable to start monitoring", exception)

            listener?.onMonitoringError(
                exception.message ?: "Unable to monitor calls."
            )

            false
        }
    }

    private fun startModernMonitoring() {

        val callback = object : TelephonyCallback(),
            TelephonyCallback.CallStateListener {

            override fun onCallStateChanged(state: Int) {
                handleCallState(state)
            }
        }

        modernCallback = callback

        telephonyManager.registerTelephonyCallback(
            appContext.mainExecutor,
            callback
        )
    }

    @Suppress("DEPRECATION")
    private fun startLegacyMonitoring() {

        val phoneListener = object : PhoneStateListener() {

            override fun onCallStateChanged(
                state: Int,
                phoneNumber: String?
            ) {
                handleCallState(state)
            }
        }

        legacyListener = phoneListener

        telephonyManager.listen(
            phoneListener,
            PhoneStateListener.LISTEN_CALL_STATE
        )
    }

    private fun handleCallState(state: Int) {

        when (state) {

            TelephonyManager.CALL_STATE_RINGING -> {
                reportState("ringing")

                listener?.onCallRinging()
            }

            TelephonyManager.CALL_STATE_OFFHOOK -> {

                wasOffHook = true

                reportState("connected")

                listener?.onCallConnected()
            }

            TelephonyManager.CALL_STATE_IDLE -> {

                if (wasOffHook) {
                    wasOffHook = false

                    reportState("ended")

                    listener?.onCallEnded()
                }
            }
        }
    }

    private fun reportState(state: String) {

        val leadId = activeLeadId ?: return

        if (lastReportedState == state) return

        lastReportedState = state

        queueManager.updateCallState(
            leadId,
            state,
            object : CallingQueueManager.Callback {

                override fun onSuccess(
                    data: org.json.JSONObject
                ) {
                    Log.d(
                        TAG,
                        "CRM call state updated: $state"
                    )

                    if (state == "ended") {
                        activeLeadId = null
                    }
                }

                override fun onError(message: String) {
                    Log.e(
                        TAG,
                        "CRM state update failed: $message"
                    )
                }
            }
        )
    }

    fun stopMonitoring() {

        try {

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {

                modernCallback?.let { callback ->
                    telephonyManager.unregisterTelephonyCallback(
                        callback
                    )
                }

                modernCallback = null

            } else {

                @Suppress("DEPRECATION")
                legacyListener?.let { phoneListener ->
                    telephonyManager.listen(
                        phoneListener,
                        PhoneStateListener.LISTEN_NONE
                    )
                }

                legacyListener = null
            }

        } catch (exception: Exception) {
            Log.e(TAG, "Error stopping call monitoring", exception)
        }

        isMonitoring = false
    }

    fun isCurrentlyMonitoring(): Boolean {
        return isMonitoring
    }

    fun clearActiveLead() {
        activeLeadId = null
        wasOffHook = false
        lastReportedState = ""
    }
}
