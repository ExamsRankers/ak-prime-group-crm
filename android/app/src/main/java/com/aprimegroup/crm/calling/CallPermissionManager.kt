package com.aprimegroup.crm.calling

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class CallPermissionManager(
    private val activity: Activity
) {

    companion object {
        const val REQUEST_PHONE_STATE = 6401
    }

    interface PermissionCallback {
        fun onPermissionGranted()
        fun onPermissionDenied(canAskAgain: Boolean)
    }

    private var callback: PermissionCallback? = null

    /**
     * Check whether READ_PHONE_STATE is already granted.
     */
    fun hasPhoneStatePermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            activity,
            Manifest.permission.READ_PHONE_STATE
        ) == PackageManager.PERMISSION_GRANTED
    }

    /**
     * Request permission when it has not been granted.
     */
    fun requestPhoneStatePermission(
        permissionCallback: PermissionCallback
    ) {
        callback = permissionCallback

        if (hasPhoneStatePermission()) {
            callback?.onPermissionGranted()
            callback = null
            return
        }

        ActivityCompat.requestPermissions(
            activity,
            arrayOf(Manifest.permission.READ_PHONE_STATE),
            REQUEST_PHONE_STATE
        )
    }

    /**
     * Call this method from Activity.onRequestPermissionsResult().
     */
    fun handlePermissionResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ): Boolean {

        if (requestCode != REQUEST_PHONE_STATE) {
            return false
        }

        val granted = hasPhoneStatePermission()

        if (granted) {
            callback?.onPermissionGranted()
        } else {
            val canAskAgain =
                ActivityCompat.shouldShowRequestPermissionRationale(
                    activity,
                    Manifest.permission.READ_PHONE_STATE
                )

            callback?.onPermissionDenied(canAskAgain)
        }

        callback = null
        return true
    }

    /**
     * Check whether Android recommends showing an explanation.
     */
    fun shouldShowPermissionRationale(): Boolean {
        return ActivityCompat.shouldShowRequestPermissionRationale(
            activity,
            Manifest.permission.READ_PHONE_STATE
        )
    }

    /**
     * Clear pending callback when Activity is destroyed.
     */
    fun clear() {
        callback = null
    }
}
