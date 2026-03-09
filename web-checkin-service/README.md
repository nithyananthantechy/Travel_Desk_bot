# Web Check-in Automation Service (PoC)

This is an experimental Python-based microservice that uses Playwright to automate flight web check-in for corporate travel. It integrates with the Smart Travel Desk Bot via a set of REST APIs and Webhooks.

## ⚠️ Legal & Ethical Warning
**This system is strictly a Proof of Concept (PoC).**
- Web check-in automation often violates the Terms of Service (ToS) of many airlines.
- This codebase **does NOT and MUST NOT** implement CAPTCHA-solving bypasses or OTP interception, as doing so introduces severe security and legal risks.
- The automation is built with "graceful failure" in mind: if an airline presents a CAPTCHA, the automation stops and hands control back to a human Travel Desk operator.
- Always review your corporate agreements with airline partners before using automation or scraping scripts in production.

## 🚀 Setup & Run

### Prerequisites
- Python 3.9+
- Pip & Virtualenv
- Chrome/Chromium dependencies (for Playwright in non-headless mode)

### Local Dev
```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
playwright install chromium
uvicorn main:app --host 0.0.0.0 --port 8000
```

### Docker (Production / PM2 Environment)
The easiest way to run this alongside the Node bot is using Docker Compose.
```bash
docker-compose up -d web-checkin
```
Ensure `NODE_API_URL` is set to point to your main Smart Travel Desk webhook endpoint (e.g. `http://host.docker.internal:3002/api/web-checkin/webhook`).

## 🧩 Airline Adapter Extension Guide

To add a new airline to this service, you must create a new adapter that implements the `AirlineAdapter` base class.

1. **Create a new file** in `adapters/`: e.g., `adapters/spicejet.py`
2. **Implement the logic**:

```python
from .base import AirlineAdapter, CheckinResult, CheckinStatus
import asyncio
import base64

class SpiceJetAdapter(AirlineAdapter):
    def __init__(self, page):
        self.page = page

    async def start_checkin(self, pnr: str, last_name: str) -> CheckinResult:
        await self.page.goto("https://www.spicejet.com/checkin")
        await self.page.fill("input[name='pnr']", pnr)
        await self.page.fill("input[name='email']", last_name)
        await self.page.click("button[type='submit']")
        
        # Example logic for OTP detection:
        if await self.page.locator("#otp-input").is_visible():
            screenshot = await self.page.screenshot()
            b64_screenshot = base64.b64encode(screenshot).decode('utf-8')
            return CheckinResult(
                status=CheckinStatus.AWAITING_OTP,
                message="SpiceJet sent an OTP to the passenger's mobile.",
                screenshot=b64_screenshot
            )

        # Example logic for Captcha detection:
        if await self.page.locator(".g-recaptcha").is_visible():
            return CheckinResult(
                status=CheckinStatus.CAPTCHA_DETECTED,
                message="Captcha detected during check-in."
            )

        # ... handle successful checkin ...

    async def submit_otp(self, otp: str) -> CheckinResult:
        await self.page.fill("#otp-input", otp)
        await self.page.click("#submit-otp")
        # Validate result and return SUCCESS
```

3. **Register it** in `main.py`:
```python
from adapters.spicejet import SpiceJetAdapter

# ... inside run_checkin() ...
elif req.airline.lower() == "spicejet":
    adapter = SpiceJetAdapter(page)
```
