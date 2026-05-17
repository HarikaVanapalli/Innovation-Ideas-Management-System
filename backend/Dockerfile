FROM python:3.10-slim

WORKDIR /app

# Install system utilities if needed
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Copy and install python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the entire backend package structure
COPY . /app/backend

# Set environment paths and behaviors
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app

EXPOSE 8000

# Execute uvicorn mapping the package main app
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
