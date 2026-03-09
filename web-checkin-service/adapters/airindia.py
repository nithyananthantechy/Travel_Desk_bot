from .base import AirlineAdapter, CheckinResult, CheckinStatus
import asyncio
import base64

class AirIndiaAdapter(AirlineAdapter):
    def __init__(self, page):
        self.page = page

    async def start_checkin(self, pnr: str, last_name: str) -> CheckinResult:
        # Template / PoC Logic for Air India
        await asyncio.sleep(2) # simulate loading
        
        # Simulate check-in without OTP for Air India PoC
        screenshot = await self.page.screenshot()
        b64_screenshot = base64.b64encode(screenshot).decode('utf-8')
        
        return CheckinResult(
            status=CheckinStatus.SUCCESS,
            message=f"Check-in successful! Auto-assigned seat 20C.",
            screenshot=b64_screenshot,
            boarding_pass_url="https://www.airindia.in/boarding-pass/XYZ789.pdf" # Mock URL
        )

    async def submit_otp(self, otp: str) -> CheckinResult:
        # Air India mock doesn't need OTP in this PoC
        return CheckinResult(
            status=CheckinStatus.FAILED,
            message="OTP not required or session expired."
        )
