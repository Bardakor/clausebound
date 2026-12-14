"""uv run python -m clausebound.api prints the OpenAPI document the interface is typed from."""

import json

from clausebound.api.app import app

print(json.dumps(app.openapi(), indent=2))
