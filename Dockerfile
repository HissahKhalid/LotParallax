FROM node:22-slim AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
COPY docs/gate.json /app/docs/gate.json
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py ./
COPY lotparallax ./lotparallax
COPY scripts ./scripts
COPY docs/gate.json ./docs/gate.json
COPY --from=web /app/web/dist ./web/dist
RUN useradd -m lab && mkdir data && chown lab data docs
USER lab
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
