# Transport Search Worker (PoC)

Python microservice providing live availability and pricing for the Smart Travel Desk bot's "Bus & Train Smart Booking" feature.

## Requirements
- Python 3.9+
- Docker

## Quick Start (Docker)
Ensure your `.env` contains:
```env
ENABLE_TRANSPORT_BOOKING_POC=true
```

Then start up via `docker-compose`:
```bash
docker-compose up -d transport-search
```
The FastAPI instance will boot on `localhost:8001`.

## Local Development
```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8001
```

## Adding Partner APIs
Currently, the system uses mock stubs in `providers/redbus.py` and `providers/irctc.py`.
To switch to real API endpoints, modify the `search` method to hit your partner endpoints natively, returning the standard `TransportOption` normalized class.
```python
class SearchProvider(ABC):
    @abstractmethod
    def search(self, origin: str, destination: str, date: str) -> List[TransportOption]:
        pass
```
