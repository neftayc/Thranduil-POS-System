FROM python:3.12-slim
WORKDIR /app
COPY requirements.lock.txt ./
RUN pip install --no-cache-dir -r requirements.lock.txt
COPY yachay_connector ./yachay_connector
COPY systems*.json ./
ENV YACHAY_MODE=remote PYTHONUNBUFFERED=1
USER nobody
CMD ["python", "-m", "yachay_connector.server"]
