package com.aprimegroup.crm.calling

import android.app.Activity
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable

class CallingScreenActivity : Activity() {

    private lateinit var queueManager: CallingQueueManager

    private lateinit var leadName: TextView
    private lateinit var leadPhone: TextView
    private lateinit var connectionStatus: TextView
    private lateinit var callStatus: TextView

    private lateinit var callButton: Button
    private lateinit var nextButton: Button
    private lateinit var skipButton: Button

    private var currentLeadId: String? = null
    private var currentPhone: String? = null
    private var isClaimed = false
    private var isCalling = false

    // Replace these with your app's secure configuration.
    private val apiBaseUrl = "https://crm.examsranker.com"
    private val deviceId = "YOUR_REGISTERED_DEVICE_ID"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        queueManager = CallingQueueManager(
            context = this,
            baseUrl = apiBaseUrl,
            deviceId = deviceId,
            tokenProvider = {
                getSharedPreferences(
                    "prime_device",
                    MODE_PRIVATE
                ).getString("device_token", "") ?: ""
            }
        )

        buildScreen()
        loadNextLead()
    }

    private fun buildScreen() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 30, 24, 24)
            gravity = Gravity.CENTER_HORIZONTAL
            setBackgroundColor(Color.rgb(9, 18, 35))
        }

        val heading = TextView(this).apply {
            text = "AK PRIME GROUP"
            textSize = 25f
            setTextColor(Color.rgb(230, 190, 100))
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }

        val subtitle = TextView(this).apply {
            text = "PRIME CRM • LIVE CALLING"
            textSize = 13f
            setTextColor(Color.LTGRAY)
            gravity = Gravity.CENTER
            setPadding(0, 8, 0, 28)
        }

        connectionStatus = createLabel("Connecting to CRM...")
        callStatus = createLabel("Waiting for lead")

        leadName = createLabel("No lead selected")
        leadName.textSize = 25f
        leadName.setTextColor(Color.WHITE)

        leadPhone = createLabel("—")
        leadPhone.textSize = 19f

        callButton = createButton("CALL NOW")
        nextButton = createButton("NEXT LEAD")
        skipButton = createButton("SKIP LEAD")

        callButton.setOnClickListener {
            openCurrentLeadDialer()
        }

        nextButton.setOnClickListener {
            moveToNextLead()
        }

        skipButton.setOnClickListener {
            skipCurrentLead()
        }

        root.addView(heading)
        root.addView(subtitle)
        root.addView(connectionStatus)
        root.addView(callStatus)
        root.addView(createSpacer(24))
        root.addView(leadName)
        root.addView(leadPhone)
        root.addView(createSpacer(30))
        root.addView(callButton)
        root.addView(nextButton)
        root.addView(skipButton)

        setContentView(root)
        updateControls()
    }

    private fun createLabel(value: String): TextView {
        return TextView(this).apply {
            text = value
            textSize = 15f
            setTextColor(Color.rgb(230, 190, 100))
            gravity = Gravity.CENTER
            setPadding(8, 12, 8, 12)
        }
    }

    private fun createButton(value: String): Button {
        return Button(this).apply {
            text = value
            isAllCaps = false
            textSize = 16f
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                setColor(Color.rgb(38, 57, 85))
                cornerRadius = 18f
            }

            val params = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                58
            )
            params.setMargins(0, 9, 0, 9)
            layoutParams = params
        }
    }

    private fun createSpacer(height: Int): View {
        return View(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                1,
                height
            )
        }
    }

    private fun loadNextLead() {
        if (isCalling) {
            showMessage("Call is active. Finish it before loading another lead.")
            return
        }

        connectionStatus.text = "Connecting to CRM..."
        callStatus.text = "Loading next lead"

        queueManager.fetchNextLead(
            object : CallingQueueManager.Callback {

                override fun onSuccess(data: org.json.JSONObject) {
                    runOnUiThread {
                        val lead = data.optJSONObject("lead")

                        if (lead == null) {
                            clearLead()
                            callStatus.text = "No leads available"
                            connectionStatus.text = "CRM Connected"
                            updateControls()
                            return@runOnUiThread
                        }

                        currentLeadId = lead.optString("_id")
                        currentPhone = lead.optString("phone")

                        leadName.text = lead.optString(
                            "name",
                            "CRM Lead"
                        )

                        leadPhone.text = currentPhone ?: "—"
                        connectionStatus.text = "CRM Connected"
                        callStatus.text = "Claiming lead..."

                        claimCurrentLead()
                    }
                }

                override fun onError(message: String) {
                    runOnUiThread {
                        clearLead()
                        connectionStatus.text = "CRM Connection Error"
                        callStatus.text = message
                        showMessage(message)
                    }
                }
            }
        )
    }

    private fun claimCurrentLead() {
        val leadId = currentLeadId ?: return

        queueManager.claimLead(
            leadId,
            object : CallingQueueManager.Callback {

                override fun onSuccess(data: org.json.JSONObject) {
                    runOnUiThread {
                        isClaimed = true
                        callStatus.text = "Lead successfully assigned"
                        updateControls()
                    }
                }

                override fun onError(message: String) {
                    runOnUiThread {
                        clearLead()
                        callStatus.text = "Unable to claim lead"
                        showMessage(message)
                        updateControls()
                    }
                }
            }
        )
    }

    private fun openCurrentLeadDialer() {
        if (!isClaimed) {
            showMessage("Please claim a lead first.")
            return
        }

        val phone = currentPhone

        if (phone.isNullOrBlank()) {
            showMessage("Lead phone number is unavailable.")
            return
        }

        val opened = queueManager.openDialer(phone)

        if (opened) {
            isCalling = true
            callStatus.text = "Dialer opened. Start the call manually."
            updateCallState("dialing")
        } else {
            showMessage("Unable to open Android dialer.")
        }

        updateControls()
    }

    private fun updateCallState(state: String) {
        val leadId = currentLeadId ?: return

        queueManager.updateCallState(
            leadId,
            state,
            object : CallingQueueManager.Callback {
                override fun onSuccess(data: org.json.JSONObject) {
                    runOnUiThread {
                        callStatus.text = "Call state: $state"
                    }
                }

                override fun onError(message: String) {
                    runOnUiThread {
                        showMessage(message)
                    }
                }
            }
        )
    }

    private fun moveToNextLead() {
        if (isCalling) {
            showMessage("Please finish the current call first.")
            return
        }

        val leadId = currentLeadId

        if (leadId == null || !isClaimed) {
            loadNextLead()
            return
        }

        queueManager.releaseLead(
            leadId,
            "user_skipped",
            object : CallingQueueManager.Callback {

                override fun onSuccess(data: org.json.JSONObject) {
                    runOnUiThread {
                        clearLead()
                        loadNextLead()
                    }
                }

                override fun onError(message: String) {
                    runOnUiThread {
                        showMessage(message)
                    }
                }
            }
        )
    }

    private fun skipCurrentLead() {
        moveToNextLead()
    }

    private fun clearLead() {
        currentLeadId = null
        currentPhone = null
        isClaimed = false
        isCalling = false

        leadName.text = "No lead selected"
        leadPhone.text = "—"

        updateControls()
    }

    private fun updateControls() {
        callButton.isEnabled = isClaimed && !isCalling
        nextButton.isEnabled = !isCalling
        skipButton.isEnabled = !isCalling
    }

    private fun showMessage(message: String) {
        Toast.makeText(
            this,
            message,
            Toast.LENGTH_LONG
        ).show()
    }

    override fun onDestroy() {
        queueManager.shutdown()
        super.onDestroy()
    }
}
