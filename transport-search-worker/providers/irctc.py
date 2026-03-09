from typing import List
from .base import SearchProvider, TransportOption, TransportType

class IRCTCProvider(SearchProvider):
    def search(self, origin: str, destination: str, date: str) -> List[TransportOption]:
        # Mock partner API response
        return [
            TransportOption(
                id="train_12675_SL",
                type=TransportType.TRAIN,
                operator="Indian Railways",
                service_no="12675",
                departure="22:30",
                arrival="06:00",
                seat_class="SL",
                available_seats=42,
                price_inr=485
            ),
            TransportOption(
                id="train_12675_3A",
                type=TransportType.TRAIN,
                operator="Indian Railways",
                service_no="12675",
                departure="22:30",
                arrival="06:00",
                seat_class="3A",
                available_seats=12,
                price_inr=1250
            ),
            TransportOption(
                id="train_12007_CC",
                type=TransportType.TRAIN,
                operator="Indian Railways",
                service_no="12007",
                departure="06:15",
                arrival="13:00",
                seat_class="CC",
                available_seats=18,
                price_inr=920
            ),
        ]
