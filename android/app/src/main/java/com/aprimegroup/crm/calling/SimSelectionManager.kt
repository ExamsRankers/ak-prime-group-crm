package com.aprimegroup.crm.calling

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.telephony.SubscriptionInfo
import android.telephony.SubscriptionManager
import android.util.Log
import androidx.core.content.ContextCompat

class SimSelectionManager(
    context: Context
) {

    companion object {
        private const val TAG = "PrimeSimManager"
        private const val PREFS_NAME = "prime_sim_settings"
        private const val KEY_SELECTED_SIM_ID = "selected_sim_id"
    }

    data class SimInfo(
        val subscriptionId: Int,
        val slotIndex: Int,
        val displayName: String,
        val carrierName: String
    )

    private val appContext = context.applicationContext

    private val preferences = appContext.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE
    )

    private val subscriptionManager =
        appContext.getSystemService(
            Context.TELEPHONY_SUBSCRIPTION_SERVICE
        ) as SubscriptionManager

    fun hasPhoneStatePermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            appContext,
            Manifest.permission.READ_PHONE_STATE
        ) == PackageManager.PERMISSION_GRANTED
    }

    /**
     * Returns SIM subscriptions currently available on the device.
     * Phone numbers are intentionally not collected.
     */
    fun getAvailableSims(): List<SimInfo> {

        if (!hasPhoneStatePermission()) {
            Log.w(TAG, "READ_PHONE_STATE permission not granted")
            return emptyList()
        }

        return try {

            val subscriptions =
                subscriptionManager.activeSubscriptionInfoList
                    ?: emptyList<SubscriptionInfo>()

            subscriptions.map { info ->

                SimInfo(
                    subscriptionId = info.subscriptionId,
                    slotIndex = info.simSlotIndex,
                    displayName = info.displayName?.toString()
                        ?: "SIM ${info.simSlotIndex + 1}",
                    carrierName = info.carrierName?.toString()
                        ?: "Unknown carrier"
                )
            }

        } catch (exception: SecurityException) {

            Log.e(TAG, "SIM permission denied", exception)
            emptyList()

        } catch (exception: Exception) {

            Log.e(TAG, "Unable to read SIM information", exception)
            emptyList()
        }
    }

    /**
     * Save a selected SIM only if it is currently available.
     */
    fun selectSim(subscriptionId: Int): Boolean {

        val availableSims = getAvailableSims()

        val exists = availableSims.any {
            it.subscriptionId == subscriptionId
        }

        if (!exists) {
            return false
        }

        return preferences.edit()
            .putInt(KEY_SELECTED_SIM_ID, subscriptionId)
            .commit()
    }

    /**
     * Returns the saved SIM if it is still available.
     */
    fun getSelectedSim(): SimInfo? {

        val savedId = preferences.getInt(
            KEY_SELECTED_SIM_ID,
            -1
        )

        if (savedId == -1) {
            return null
        }

        return getAvailableSims().firstOrNull {
            it.subscriptionId == savedId
        }
    }

    /**
     * Clear saved SIM selection.
     */
    fun clearSelection() {
        preferences.edit()
            .remove(KEY_SELECTED_SIM_ID)
            .apply()
    }
}
