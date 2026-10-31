FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY enrichment ./enrichment
RUN useradd --create-home worker
USER worker
CMD ["python", "-m", "enrichment.worker"]
