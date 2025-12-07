from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI
from pydantic import BaseModel
import numpy as np
import joblib
import os
from fastapi.middleware.cors import CORSMiddleware

# --------------------------------------------------------
# 1. Load Model
# --------------------------------------------------------
current_dir = os.path.dirname(os.path.abspath(__file__))
model_path = os.path.join(current_dir, "..", "src", "model.pkl")
model = joblib.load(model_path)

app = FastAPI()

# --------------------------------------------------------
# 2. Enable CORS so React can call FastAPI
# --------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],         # Allow all frontend origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --------------------------------------------------------
# 3. Input Schema (MATCHES EXACTLY YOUR REACT FRONTEND)
# --------------------------------------------------------
class InputData(BaseModel):
    age: int
    gender: str
    pulse_rate: int
    systolic_bp: int
    diastolic_bp: int
    glucose: int
    height: int
    weight: int
    bmi: float
    family_diabetes: bool
    hypertensive: bool
    family_hypertension: bool
    cardiovascular_disease: bool
    stroke: bool


# --------------------------------------------------------
# 4. Map gender + booleans to numeric
# --------------------------------------------------------
def preprocess(data: InputData):

    gender_map = {"male": 0, "female": 1, "other": 2}

    gender = gender_map.get(data.gender.lower(), 0)

    return np.array([[
        data.age,
        gender,
        data.pulse_rate,
        data.systolic_bp,
        data.diastolic_bp,
        data.glucose,
        data.height,
        data.weight,
        data.bmi,
        int(data.family_diabetes),
        int(data.hypertensive),
        int(data.family_hypertension),
        int(data.cardiovascular_disease),
        int(data.stroke)
    ]])


# --------------------------------------------------------
# 5. Prediction Endpoint
# --------------------------------------------------------
@app.post("/predict")
def predict(data: InputData):

    X = preprocess(data)
    prediction = model.predict(X)[0]

    return {"prediction": int(prediction)}  # 0 or 1


# --------------------------------------------------------
# 6. Root (Optional)
# --------------------------------------------------------
@app.get("/")
def root():
    return {"message": "Diabetes ML API Running!"}
