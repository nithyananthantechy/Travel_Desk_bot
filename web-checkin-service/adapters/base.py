from abc import ABC, abstractmethod
from typing import Optional
from enum import Enum
from pydantic import BaseModel

class CheckinStatus(str, Enum):
    AWAITING_OTP = "awaiting_otp"
    SUCCESS = "success"
    FAILED = "failed"
    CAPTCHA_DETECTED = "captcha_detected"

class CheckinResult(BaseModel):
    status: CheckinStatus
    message: str
    screenshot: Optional[str] = None
    boarding_pass_url: Optional[str] = None
    boarding_pass_data: Optional[str] = None # Base64 encoded file content

class AirlineAdapter(ABC):
    """
    Base class for all airline web check-in adapters.
    """
    
    @abstractmethod
    def __init__(self, page):
        self.page = page

    @abstractmethod
    async def start_checkin(self, pnr: str, last_name: str) -> CheckinResult:
        """
        Navigates to the airline's check-in page and attempts to submit the PNR.
        Returns the result of the initial attempt (e.g. asking for OTP, captcha).
        """
        pass

    @abstractmethod
    async def submit_otp(self, otp: str) -> CheckinResult:
        """
        Submits the OTP if the initial checkin required it.
        """
        pass
