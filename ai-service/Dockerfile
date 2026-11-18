FROM python:3.12-alpine
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 AI_HOST=0.0.0.0 AI_PORT=8091
RUN apk add --no-cache tzdata && adduser -D -u 10001 app
COPY --chown=app:app ai_service ./ai_service
USER app
EXPOSE 8091
CMD ["python", "-m", "ai_service"]
