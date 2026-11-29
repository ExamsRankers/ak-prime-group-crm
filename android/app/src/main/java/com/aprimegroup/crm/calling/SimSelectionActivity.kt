package com.aprimegroup.crm.calling

import android.app.Activity
import android.os.Bundle
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

class SimSelectionActivity : Activity() {

    private lateinit var simManager: SimSelectionManager
    private lateinit var simContainer: LinearLayout
    private lateinit var selectedStatus: TextView

    private val navy = Color.rgb(9, 18, 35)
    private val gold = Color.rgb(230, 190, 100)
    private val cardColor = Color.rgb(29, 43, 64)
    private val white = Color.WHITE

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        simManager = SimSelectionManager(this)

        buildScreen()
        loadAvailableSims()
    }

    private fun buildScreen() {

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(22, 28, 22, 22)
            setBackgroundColor(navy)
        }

        val heading = TextView(this).apply {
            text = "AK PRIME GROUP"
            textSize = 25f
            setTextColor(gold)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
        }

        val subtitle = TextView(this).apply {
            text = "PRIME CRM • SIM SETTINGS"
            textSize = 14f
            setTextColor(Color.LTGRAY)
            gravity = Gravity.CENTER
            setPadding(0, 8, 0, 25)
        }

        val title = TextView(this).apply {
            text = "Select Calling SIM"
            textSize = 22f
            setTextColor(white)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(0, 10, 0, 10)
        }

        selectedStatus = TextView(this).apply {
            text = "Checking SIM selection..."
            textSize = 14f
            setTextColor(gold)
            gravity = Gravity.CENTER
            setPadding(0, 10, 0, 20)
        }

        simContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        }

        val refreshButton = createButton("REFRESH SIM LIST")

        refreshButton.setOnClickListener {
            loadAvailableSims()
        }

        val clearButton = createButton("CLEAR SELECTION")

        clearButton.setOnClickListener {
            simManager.clearSelection()
            loadAvailableSims()
            showMessage("SIM selection cleared.")
        }

        root.addView(heading)
        root.addView(subtitle)
        root.addView(title)
        root.addView(selectedStatus)
        root.addView(simContainer)
        root.addView(refreshButton)
        root.addView(clearButton)

        setContentView(root)
    }

    private fun loadAvailableSims() {

        simContainer.removeAllViews()

        if (!simManager.hasPhoneStatePermission()) {
            selectedStatus.text =
                "Phone permission required to view SIM subscriptions."

            val permissionButton = createButton(
                "OPEN APP SETTINGS"
            )

            permissionButton.setOnClickListener {
                openAppSettings()
            }

            simContainer.addView(permissionButton)
            return
        }

        val sims = simManager.getAvailableSims()

        if (sims.isEmpty()) {
            selectedStatus.text = "No active SIM subscriptions found."

            val emptyMessage = TextView(this).apply {
                text = "Please insert or activate a SIM card."
                textSize = 15f
                setTextColor(Color.LTGRAY)
                gravity = Gravity.CENTER
                setPadding(10, 30, 10, 30)
            }

            simContainer.addView(emptyMessage)
            return
        }

        val selectedSim = simManager.getSelectedSim()

        selectedStatus.text = if (selectedSim != null) {
            "Selected: ${selectedSim.displayName}"
        } else {
            "Choose your preferred calling SIM"
        }

        sims.forEach { sim ->

            val isSelected =
                selectedSim?.subscriptionId == sim.subscriptionId

            simContainer.addView(
                createSimCard(
                    sim = sim,
                    isSelected = isSelected
                )
            )
        }
    }

    private fun createSimCard(
        sim: SimSelectionManager.SimInfo,
        isSelected: Boolean
    ): LinearLayout {

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(18, 16, 18, 16)

            background = GradientDrawable().apply {
                setColor(cardColor)
                cornerRadius = 18f
                setStroke(
                    if (isSelected) 3 else 1,
                    if (isSelected) gold else Color.DKGRAY
                )
            }

            val params = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )

            params.setMargins(0, 8, 0, 12)
            layoutParams = params
        }

        val simTitle = TextView(this).apply {
            text = "SIM ${sim.slotIndex + 1} • ${sim.displayName}"
            textSize = 19f
            setTextColor(gold)
            typeface = Typeface.DEFAULT_BOLD
        }

        val carrier = TextView(this).apply {
            text = "Operator: ${sim.carrierName}"
            textSize = 14f
            setTextColor(Color.LTGRAY)
            setPadding(0, 8, 0, 8)
        }

        val status = TextView(this).apply {
            text = if (isSelected) {
                "CURRENTLY SELECTED"
            } else {
                "AVAILABLE"
            }

            textSize = 12f
            setTextColor(
                if (isSelected) gold else Color.LTGRAY
            )
        }

        val selectButton = createButton(
            if (isSelected) "SELECTED" else "SELECT THIS SIM"
        )

        selectButton.isEnabled = !isSelected

        selectButton.setOnClickListener {
            selectSim(sim.subscriptionId)
        }

        card.addView(simTitle)
        card.addView(carrier)
        card.addView(status)
        card.addView(selectButton)

        return card
    }

    private fun selectSim(subscriptionId: Int) {

        val saved = simManager.selectSim(subscriptionId)

        if (saved) {
            showMessage("Preferred SIM saved successfully.")
            loadAvailableSims()
        } else {
            showMessage(
                "Unable to select SIM. Please refresh and try again."
            )
        }
    }

    private fun createButton(label: String): Button {

        return Button(this).apply {
            text = label
            isAllCaps = false
            textSize = 14f
            setTextColor(white)

            background = GradientDrawable().apply {
                setColor(Color.rgb(38, 57, 85))
                cornerRadius = 16f
            }

            val params = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                54
            )

            params.setMargins(0, 6, 0, 6)
            layoutParams = params
        }
    }

    private fun openAppSettings() {

        val intent = android.content.Intent(
            android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS
        )

        intent.data = android.net.Uri.parse(
            "package:$packageName"
        )

        startActivity(intent)
    }

    private fun showMessage(message: String) {
        Toast.makeText(
            this,
            message,
            Toast.LENGTH_LONG
        ).show()
    }

    override fun onResume() {
        super.onResume()

        if (::simManager.isInitialized &&
            ::simContainer.isInitialized
        ) {
            loadAvailableSims()
        }
    }
}
