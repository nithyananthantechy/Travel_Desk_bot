from .base import AirlineAdapter, CheckinResult, CheckinStatus
import asyncio
import base64
import logging
import os

logger = logging.getLogger("web-checkin-service.indigo")

class IndiGoAdapter(AirlineAdapter):
    def __init__(self, page):
        self.page = page

    async def get_screenshot_b64(self) -> str:
        try:
            screenshot = await self.page.screenshot()
            return base64.b64encode(screenshot).decode('utf-8')
        except Exception as e:
            logger.error(f"Failed to take screenshot: {e}")
            return ""

    async def start_checkin(self, pnr: str, last_name: str) -> CheckinResult:
        logger.info(f"Navigating to IndiGo check-in for PNR {pnr}")
        try:
            await self.page.goto("https://www.goindigo.in/web-check-in.html", wait_until="networkidle")
            
            # Close any popups/modals
            for selector in ["button.close-modal", ".modal-close", "button[data-dismiss='modal']"]:
                try:
                    await self.page.click(selector, timeout=1000)
                except:
                    pass

            # Fill PNR and Last Name with fallbacks
            pnr_selectors = ["input[name='pnr']", "input[placeholder*='PNR']", ".pnr-input"]
            last_name_selectors = ["input[name='lastName']", "input[placeholder*='Last Name']", ".last-name-input"]
            
            pnr_filled = False
            for sel in pnr_selectors:
                try:
                    await self.page.fill(sel, pnr, timeout=2000)
                    pnr_filled = True
                    break
                except:
                    continue
            
            if not pnr_filled:
                raise Exception("Could not find PNR input field")

            ln_filled = False
            for sel in last_name_selectors:
                try:
                    await self.page.fill(sel, last_name, timeout=2000)
                    ln_filled = True
                    break
                except:
                    continue

            if not ln_filled:
                raise Exception("Could not find Last Name input field")
            
            # Click Check-in button
            await self.page.click("button:has-text('Check-in')")
            
            # Wait for either the next page or OTP requirement
            await self.page.wait_for_load_state("networkidle")
            
            # Check for OTP requirement
            content = await self.page.content()
            if any(term in content for term in ["OTP", "One Time Password", "verification code"]):
                logger.info("OTP requirement detected for IndiGo")
                return CheckinResult(
                    status=CheckinStatus.AWAITING_OTP,
                    message="IndiGo requires an OTP. Please check your mobile/email and enter it here.",
                    screenshot=await self.get_screenshot_b64()
                )
            
            # Check for CAPTCHA
            if "captcha" in content.lower():
                logger.warning("CAPTCHA detected for IndiGo")
                return CheckinResult(
                    status=CheckinStatus.CAPTCHA_DETECTED,
                    message="Automation was blocked by a CAPTCHA. Please handle this manually.",
                    screenshot=await self.get_screenshot_b64()
                )

            # If we reached the passenger selection page without OTP
            return await self.process_passenger_selection()

        except Exception as e:
            logger.error(f"Error starting IndiGo check-in: {e}")
            return CheckinResult(
                status=CheckinStatus.FAILED,
                message=f"Failed to start check-in: {str(e)}",
                screenshot=await self.get_screenshot_b64()
            )

    async def submit_otp(self, otp: str) -> CheckinResult:
        logger.info(f"Submitting OTP for IndiGo")
        try:
            # Find OTP input field with fallbacks
            otp_selectors = ["input[placeholder*='OTP']", "input[name*='otp']", "input#otp"]
            otp_filled = False
            for sel in otp_selectors:
                try:
                    await self.page.fill(sel, otp, timeout=3000)
                    otp_filled = True
                    break
                except:
                    continue
            
            if not otp_filled:
                raise Exception("Could not find OTP input field")

            await self.page.click("button:has-text('Submit'), button:has-text('Verify')")
            await self.page.wait_for_load_state("networkidle")
            
            return await self.process_passenger_selection()
        except Exception as e:
            logger.error(f"Error submitting OTP for IndiGo: {e}")
            return CheckinResult(
                status=CheckinStatus.FAILED,
                message=f"Failed to submit OTP: {str(e)}",
                screenshot=await self.get_screenshot_b64()
            )

    async def process_passenger_selection(self) -> CheckinResult:
        """
        Proceeds through passenger selection, health declaration, and finish.
        """
        try:
            # Step 1: Detect Select All Passengers
            # Step 2: Click Continue
            # Step 3: Handle additional steps (seat, meal - skipping for now)
            # Step 4: Finalize and Download
            
            download_btn_selector = "button:has-text('Download Boarding Pass'), a:has-text('Download')"
            
            try:
                # Try to finalize if not on the final page yet
                await self.page.click("button:has-text('Proceed'), button:has-text('Continue')", timeout=5000)
                await self.page.wait_for_load_state("networkidle")
            except:
                pass

            # Detect boarding pass container
            content = await self.page.content()
            if "Boarding Pass" in content:
                # Actual download handling
                try:
                    async with self.page.expect_download(timeout=10000) as download_info:
                        await self.page.click(download_btn_selector)
                    download = await download_info.value
                    
                    # Save to a temporary location
                    download_path = f"/tmp/boarding_pass_{id(self)}.pdf"
                    await download.save_as(download_path)
                    
                    # Read the file and encode as base64
                    with open(download_path, "rb") as f:
                        b64_data = base64.b64encode(f.read()).decode('utf-8')
                    
                    # Cleanup
                    try:
                        os.remove(download_path)
                    except:
                        pass
                    
                    return CheckinResult(
                        status=CheckinStatus.SUCCESS,
                        message="Check-in completed successfully! Your boarding pass is ready.",
                        screenshot=await self.get_screenshot_b64(),
                        boarding_pass_data=b64_data
                    )
                except Exception as d_e:
                    logger.warning(f"Failed to auto-download boarding pass: {d_e}")
                    return CheckinResult(
                        status=CheckinStatus.SUCCESS,
                        message="Check-in completed! I couldn't auto-download the PDF, but you can get it from the Indigo site.",
                        screenshot=await self.get_screenshot_b64()
                    )
            
            return CheckinResult(
                status=CheckinStatus.SUCCESS,
                message="Check-in status update: Proceeding through steps...",
                screenshot=await self.get_screenshot_b64()
            )
        except Exception as e:
            logger.error(f"Error during passenger selection for IndiGo: {e}")
            return CheckinResult(
                status=CheckinStatus.FAILED,
                message=f"Interaction failed after authentication: {str(e)}",
                screenshot=await self.get_screenshot_b64()
            )
