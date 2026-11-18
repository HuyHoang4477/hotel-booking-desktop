class AppError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


def bad_request(message: str) -> AppError:
    return AppError(400, "INVALID_REQUEST", message)
