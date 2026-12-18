const express = require("express");
require("dotenv").config();
const router = express.Router();
const { createClient } = require("@supabase/supabase-js");
const fetch = require("node-fetch"); // npm i node-fetch

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

const ALERT_EMAIL = process.env.ALERT_EMAIL;

router.post("/", async (req, res) => {
  const { device_id, platform, language, location } = req.body;

  console.log("➡️ /api/device-track called");
  console.log("📥 Payload:", { device_id, platform, language, location });

  if (!device_id) return res.status(400).json({ error: "Missing device_id" });

  try {
    // 1️⃣ Check if device exists
    const { data: existing, error: selectError } = await supabase
      .from("devices")
      .select("device_id")
      .eq("device_id", device_id)
      .single();

    if (selectError && selectError.code !== "PGRST116") {
      console.error("❌ Supabase select error:", selectError);
    }

    let isNewDevice = false;

    if (!existing) {
      isNewDevice = true;
      console.log("🆕 New device detected");

      const { data: inserted, error: insertError } = await supabase
        .from("devices")
        .insert([{
          device_id,
          platform,
          language,
          location: location || "Unknown",
          first_seen: new Date(),
          last_seen: new Date()
        }])
        .select();

      if (insertError) {
        console.error("❌ Insert failed:", insertError);
      } else {
        console.log("✅ Device inserted:", inserted);
      }
    } else {
      console.log("♻️ Existing device, updating last_seen");

      const { data: updated, error: updateError } = await supabase
        .from("devices")
        .update({ last_seen: new Date() })
        .eq("device_id", device_id)
        .select();

      if (updateError) console.error("❌ Update failed:", updateError);
      else console.log("✅ Device updated:", updated);
    }

    // =========================
    // 📊 STATISTICS
    // =========================
    const { data: devices, error: fetchError } = await supabase
      .from("devices")
      .select("device_id, first_seen");

    if (fetchError) {
      console.error("❌ Fetch devices failed:", fetchError);
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const todayDevices = devices.filter(d => new Date(d.first_seen) >= startOfToday).length;
    const last7DaysDevices = devices.filter(d => new Date(d.first_seen) >= sevenDaysAgo).length;
    const totalDevices = devices.length;

    // =========================
    // 📧 FORMSpree PLAIN TEXT MAIL
    // =========================
    if (isNewDevice) {
      console.log("📧 Sending Formspree email");

      const formData = new URLSearchParams();
      formData.append("_subject", "📱 New device on BetaVersionWebsite");
      formData.append("_replyto", ALERT_EMAIL || "noreply@betaversion.com");
      formData.append("email", ALERT_EMAIL || "test@betaversion.com");

      formData.append(
        "message",
        `🆕 New Device Detected

Platform: ${platform}
Language: ${language}
Location: ${location || "Unknown"}

Stats:
Today: ${todayDevices}
Last 7 days: ${last7DaysDevices}
Total: ${totalDevices}`
      );

      try {
        const response = await fetch("https://formspree.io/f/xqeqngke", {
          method: "POST",
          body: formData,
          headers: { "Accept": "application/json" }
        });

        console.log("📨 Formspree status:", response.status);
        console.log("📨 Formspree response:", await response.text());
      } catch (err) {
        console.error("❌ Formspree fetch failed:", err);
      }
    }

    // =========================
    // ✅ RESPONSE
    // =========================
    res.json({ isNewDevice, totalDevices, todayDevices, last7DaysDevices });

  } catch (err) {
    console.error("🔥 Device tracking error:", err);
    res.status(500).json({ error: "Device tracking failed" });
  }
});

module.exports = router;
