package com.akprimegroup.stockcrm

import android.app.Activity
import android.os.Bundle
import android.widget.TextView

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = TextView(this)
        view.text = "AK PRIME GROUP Stock CRM\nAndroid calling module scaffold"
        view.textSize = 22f
        view.setPadding(32, 48, 32, 32)
        setContentView(view)
    }
}
