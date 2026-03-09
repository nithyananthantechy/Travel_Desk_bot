import os
import asyncio
import logging
from typing import Dict, Any

from fastapi import FastAPI, BackgroundTasks, HTTPException
from pydantic import BaseModel
import requests
from playwright.async_api import async_playwright

from adapters.indigo import IndiGoAdapter
from adapters.airindia import AirIndiaAdapter
from adapters.base import CheckinStatus

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("web-checkin-service")

app = FastAPI(title="Web Check-in Service (PoC)")

NODE_API_URL = os.getenv("NODE_API_URL", "http://localhost:3002/api/web-checkin/webhook")

class CheckinRequest(BaseModel):
    request_id: str
    pnr: str
    last_name: str
    airline: str

class OtpRequest(BaseModel):
    request_id: str
    otp: str

# In-memory store for active sessions in this PoC
active_sessions: Dict[str, Any] = {}

def send_webhook(request_id: str, status: str, message: str, screenshot: str = None, boarding_pass_url: str = None, boarding_pass_data: str = None):
    try:
        payload = {
            "request_id": request_id,
            "status": status,
            "message": message
        }
        if screenshot:
            payload["screenshot"] = screenshot
        if boarding_pass_url:
            payload["boarding_pass_url"] = boarding_pass_url
        if boarding_pass_data:
            payload["boarding_pass_data"] = boarding_pass_data
        
        requests.post(NODE_API_URL, json=payload, timeout=5)
    except Exception as e:
        logger.error(f"Failed to send webhook to Node API: {e}")

async def run_checkin(req: CheckinRequest):
    logger.info(f"Starting check-in automation for request {req.request_id} ({req.airline})")
    try:
        pw = await async_playwright().start()
        # Ensure we run in a visible browser for Real Chrome requirement
        browser = await pw.chromium.launch(headless=False) 
        context = await browser.new_context()
        page = await context.new_page()

        if req.airline.lower() == "indigo":
            adapter = IndiGoAdapter(page)
        elif req.airline.lower() == "airindia":
            adapter = AirIndiaAdapter(page)
        else:
            send_webhook(req.request_id, "failed", f"Unsupported airline: {req.airline}")
            await browser.close()
            return

        # Store session in case OTP is needed
        active_sessions[req.request_id] = {
            "browser": browser,
            "page": page,
            "adapter": adapter,
            "pw": pw
        }

        result = await adapter.start_checkin(req.pnr, req.last_name)
        
        send_webhook(
            req.request_id, 
            result.status.value, 
            result.message, 
            result.screenshot, 
            result.boarding_pass_url,
            result.boarding_pass_data
        )

        if result.status != CheckinStatus.AWAITING_OTP:
            # We are done (success or failed entirely)
            await cleanup_session(req.request_id)

    except Exception as e:
        logger.error(f"Check-in failed with error: {e}")
        send_webhook(req.request_id, "failed", f"Internal automation error: {str(e)}")
        await cleanup_session(req.request_id)

async def cleanup_session(request_id: str):
    session = active_sessions.pop(request_id, None)
    if session:
        try:
            await session["browser"].close()
            await session["pw"].stop()
        except Exception:
            pass

@app.post("/checkin")
async def start_checkin(req: CheckinRequest, background_tasks: BackgroundTasks):
    if req.request_id in active_sessions:
        raise HTTPException(status_code=400, detail="Automation already running for this request_id")
    
    background_tasks.add_task(run_checkin, req)
    return {"status": "started", "message": "Automation worker queued"}


@app.post("/checkin/otp")
async def submit_otp(req: OtpRequest, background_tasks: BackgroundTasks):
    session = active_sessions.get(req.request_id)
    if not session:
        raise HTTPException(status_code=404, detail="No active session waiting for OTP for this request_id")
    
    async def process_otp():
        try:
            adapter = session["adapter"]
            logger.info(f"Submitting OTP for {req.request_id}")
            result = await adapter.submit_otp(req.otp)
            
            send_webhook(
                req.request_id, 
                result.status.value, 
                result.message, 
                result.screenshot, 
                result.boarding_pass_url,
                result.boarding_pass_data
            )
        except Exception as e:
            logger.error(f"Failed processing OTP: {e}")
            send_webhook(req.request_id, "failed", f"Error submitting OTP: {str(e)}")
        finally:
            await cleanup_session(req.request_id)

    background_tasks.add_task(process_otp)
    return {"status": "processing", "message": "OTP submitted to worker"}
