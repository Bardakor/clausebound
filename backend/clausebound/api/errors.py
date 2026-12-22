"""One shape for every refusal."""

from fastapi.responses import JSONResponse

from clausebound.api.schemas import ErrorDetail, ErrorResponse


def error_response(status_code: int, code: str, message: str) -> JSONResponse:
    body = ErrorResponse(error=ErrorDetail(code=code, message=message))
    return JSONResponse(body.model_dump(), status_code, headers={"Cache-Control": "no-store"})
