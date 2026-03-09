import logging
from typing import List
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel

from providers.base import TransportOption
from providers.redbus import RedBusProvider
from providers.irctc import IRCTCProvider

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("transport-search")

app = FastAPI(title="Transport Search Service (PoC)")

class SearchResponse(BaseModel):
    options: List[TransportOption]

@app.get("/search", response_model=SearchResponse)
def search_options(
    type: str = Query(..., description="bus or train"),
    origin: str = Query("DEL", description="Origin code"),
    destination: str = Query("BOM", description="Destination code"),
    date: str = Query("2026-03-01", description="Travel date")
):
    logger.info(f"Searching {type} options from {origin} to {destination} on {date}")
    
    if type.lower() == "bus":
        provider = RedBusProvider()
    elif type.lower() == "train":
        provider = IRCTCProvider()
    else:
        raise HTTPException(status_code=400, detail="Unsupported transport type")
        
    try:
        options = provider.search(origin, destination, date)
        return SearchResponse(options=options)
    except Exception as e:
        logger.error(f"Search failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))
