class ServiceError(Exception):
    """A refusal the caller can act on. `code` is stable; `message` is written for people."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def not_found(what: str) -> ServiceError:
    return ServiceError(404, "not_found", f"{what} was not found.")
