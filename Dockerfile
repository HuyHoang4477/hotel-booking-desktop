# =============================================================
# LuxStay / Hotel Booking - Dockerfile tong hop
# Build context la thu muc goc cua repo. Chon service bang --target:
#   docker build --target backend    -t hotel-booking-backend .
#   docker build --target ai-service -t hotel-booking-ai-service .
# Thong thuong chi can: docker compose up -d --build
# =============================================================

# ---------- Backend: build (Maven) ----------
FROM maven:3.9-eclipse-temurin-25 AS backend-build
WORKDIR /workspace

# Cache dependency truoc de build lai nhanh hon khi chi doi code
COPY backend/pom.xml .
RUN --mount=type=cache,target=/root/.m2 mvn -B -q dependency:go-offline

COPY backend/src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -q clean package -DskipTests \
    && cp target/*.jar /workspace/app.jar

# ---------- Backend: runtime (Spring Boot) ----------
FROM eclipse-temurin:25-jre-alpine AS backend
WORKDIR /app

# User khong phai root de chay an toan hon
RUN addgroup -S spring && adduser -S spring -G spring
COPY --from=backend-build /workspace/app.jar app.jar
USER spring

EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]

# ---------- AI service (Python, chi dung thu vien chuan) ----------
FROM python:3.12-alpine AS ai-service
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    AI_HOST=0.0.0.0 \
    AI_PORT=8091

RUN apk add --no-cache tzdata && adduser -D -u 10001 app
COPY --chown=app:app ai-service/ai_service ./ai_service
USER app

EXPOSE 8091
CMD ["python", "-m", "ai_service"]
