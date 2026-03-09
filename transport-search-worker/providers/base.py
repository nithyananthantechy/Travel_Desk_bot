from abc import ABC, abstractmethod
from typing import List
from pydantic import BaseModel
from enum import Enum

class TransportType(str, Enum):
    BUS = "bus"
    TRAIN = "train"

class TransportOption(BaseModel):
    id: str
    type: TransportType
    operator: str
    service_no: str
    departure: str
    arrival: str
    seat_class: str
    available_seats: int
    price_inr: int

class SearchProvider(ABC):
    @abstractmethod
    def search(self, origin: str, destination: str, date: str) -> List[TransportOption]:
        pass
