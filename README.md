# Hackathon

My hackathon projects, one folder each.

---

## Closet Kaki · JustBuildLah, 5 Dec 2026

**An outfit planner built for Singapore.** It dresses you for 33°C outside and 18°C aircon inside, plans trips
from clothes you already own, checks its own work, and shows you wearing the result. Built with the
Gemini 4 family and deployed on Cloud Run.

<p align="center">
  <a href="Gemini%204/README.md"><img src="Gemini%204/docs/screenshots/home.jpg" alt="Closet Kaki home screen: stylist chat with example requests above the wardrobe grid" width="860"/></a>
</p>

<p align="center">
  <a href="https://wardrobe-planner-h6e6bvpd7q-as.a.run.app"><b>Open the live app</b></a> ·
  <a href="https://youtu.be/8n2RasWcFjE"><b>▶ Watch the demo video</b></a> ·
  <a href="Gemini%204/README.md"><b>Read the full README</b></a> ·
  <a href="Gemini%204/"><b>Browse the code</b></a>
</p>

| | |
|---|---|
| 👗 **Plans from your real wardrobe** | Every item it picks is one you own, from 33 tagged pieces. |
| ✅ **Checks its own work** | A plain-Python Rule Checker and three Gemini critics review every plan; a Fixer repairs what fails. |
| 📷 **"What am I wearing?"** | A photo in, your matching wardrobe items out, plus what to add for the aircon. |
| 🪞 **Try-On** | See yourself wearing any planned outfit. |

<p align="center">
  <img src="Gemini%204/docs/screenshots/plan-workday.jpg" alt="Outfit card for a CBD client meeting then hawker dinner, repaired in 2 rounds, with three critic scores" width="860"/>
</p>

<p align="center"><img src="Gemini 4/docs/screenshots/plan-bali.jpg" alt="Closet Kaki: the Bali request and its 3-day plan" width="900"/></p>

<p align="center"><img src="Gemini 4/docs/screenshots/tryon-bali.jpg" alt="Closet Kaki: 3-day Bali plan with a Before/After Try-On for each day" width="900"/></p>

<p align="center"><img src="Gemini 4/docs/screenshots/slides.jpg" alt="Closet Kaki pitch deck: six intro slides" width="900"/></p>

**Stack:** Python · FastAPI · Gemini 4 (Hydrogen, Neon, Carbon) · Nano Banana 2 Lite & 2.1 · Gemini 3.5 Transcribe · Gemini 3.8 Flash TTS · Google Search grounding · Cloud Run
