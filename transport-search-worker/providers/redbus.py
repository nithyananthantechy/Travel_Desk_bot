from typing import List
from .base import SearchProvider, TransportOption, TransportType

class RedBusProvider(SearchProvider):
    def search(self, origin: str, destination: str, date: str) -> List[TransportOption]:
        # Mock partner API response
        return [
            TransportOption(
                id="bus_rb_101",
                type=TransportType.BUS,
                operator="IntrCity SmartBus",
                service_no="ICB101",
                departure="22:30",
                arrival="06:00",
                seat_class="Volvo AC Sleeper",
                available_seats=12,
                price_inr=1200
            ),
            TransportOption(
                id="bus_rb_102",
                type=TransportType.BUS,
                operator="Zingbus",
                service_no="ZB202",
                departure="23:15",
                arrival="06:45",
                seat_class="AC Seater/Sleeper",
                available_seats=4,
                price_inr=950
            ),
             TransportOption(
                id="bus_rb_103",
                type=TransportType.BUS,
                operator="VRL Travels",
                service_no="VRL300",
                departure="21:00",
                arrival="05:30",
                seat_class="Non-AC Sleeper",
                available_seats=20,
                price_inr=750
            )
        ]
