import os
from datetime import datetime

from flask import Flask, request, jsonify
from flask_cors import CORS, cross_origin
from flask_sqlalchemy import SQLAlchemy

import numpy as np
import tensorflow as tf
import joblib

# ------------------------
# App & CORS config
# ------------------------
app = Flask(__name__)

# Allow all origins for development
CORS(app, resources={r"/*": {"origins": "*"}}, supports_credentials=True)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# ------------------------
# Database config (SQLite)
# ------------------------
DB_PATH = os.path.join(BASE_DIR, "diabetes.db")
app.config["SQLALCHEMY_DATABASE_URI"] = f"sqlite:///{DB_PATH}"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)


# ------------------------
# Database model
# ------------------------
class Prediction(db.Model):
    __tablename__ = "predictions"

    id = db.Column(db.Integer, primary_key=True)

    user_id = db.Column(db.String(100), nullable=True)

    # 👇 yaha gender STRING rakha hai, float nahi
    age = db.Column(db.Float, nullable=False)
    gender = db.Column(db.String(20), nullable=True)

    # optional / nullable vitals
    pulse_rate = db.Column(db.Float, nullable=True)
    systolic_bp = db.Column(db.Float, nullable=False)
    diastolic_bp = db.Column(db.Float, nullable=False)
    glucose = db.Column(db.Float, nullable=False)

    height = db.Column(db.Float, nullable=True)
    weight = db.Column(db.Float, nullable=True)
    bmi = db.Column(db.Float, nullable=False)

    family_diabetes = db.Column(db.Boolean, default=False)
    hypertensive = db.Column(db.Boolean, default=False)
    family_hypertension = db.Column(db.Boolean, default=False)
    cardiovascular_disease = db.Column(db.Boolean, default=False)
    stroke = db.Column(db.Boolean, default=False)

    probability = db.Column(db.Float, nullable=False)
    prediction = db.Column(db.Integer, nullable=False)  # 0 / 1
    label = db.Column(db.String(50), nullable=False)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)


# ------------------------
# Load model & scaler
# ------------------------
MODEL_PATH = os.path.join(BASE_DIR, "diabetes_model.h5")
SCALER_PATH = os.path.join(BASE_DIR, "diabetes_scaler.pkl")

try:
    model = tf.keras.models.load_model(MODEL_PATH)
    scaler = joblib.load(SCALER_PATH)
    print("✅ Model and scaler loaded successfully.")
except Exception as e:
    print("❌ Error loading model/scaler:", e)
    model = None
    scaler = None


# ------------------------
# Helper: build features for ML model
# ------------------------
def build_features(data: dict) -> np.ndarray:
    """
    Model expects EXACTLY 14 features.
    We send all available features + pad missing ones with 0.
    """

    # The 10 features coming from frontend
    age = float(data.get("age", 0))
    bmi = float(data.get("bmi", 0))
    systolic = float(data.get("systolicBp", 0))
    diastolic = float(data.get("diastolicBp", 0))
    glucose = float(data.get("glucose", 0))

    family_diabetes = 1 if data.get("familyDiabetes") else 0
    hypertensive = 1 if data.get("hypertensive") else 0
    family_hypertension = 1 if data.get("familyHypertension") else 0
    cardiovascular = 1 if data.get("cardiovascularDisease") else 0
    stroke = 1 if data.get("stroke") else 0

    # 4 EXTRA FEATURES REQUIRED BY SCALER — pad with 0
    extra_1 = 0.0
    extra_2 = 0.0
    extra_3 = 0.0
    extra_4 = 0.0

    feats = [
        age,
        bmi,
        systolic,
        diastolic,
        glucose,
        family_diabetes,
        hypertensive,
        family_hypertension,
        cardiovascular,
        stroke,
        extra_1,
        extra_2,
        extra_3,
        extra_4,
    ]

    return np.array(feats).reshape(1, -1)


# ------------------------
# Routes
# ------------------------
@app.route("/", methods=["GET"])
def home():
    return jsonify({"message": "Diabetes Prediction Backend with SQLite is running"})


@app.route("/predict", methods=["POST", "OPTIONS"])
@cross_origin()  # allow CORS on this route
def predict():
    if request.method == "OPTIONS":
        # Handle preflight CORS request
        return jsonify({"message": "OK"}), 200

    if model is None or scaler is None:
        return jsonify({"error": "Model or scaler not loaded"}), 500

    try:
        data = request.get_json(force=True)

        # ---------------- ML prediction ----------------
        X = build_features(data)
        X_scaled = scaler.transform(X)

        prob = float(model.predict(X_scaled)[0][0])  # sigmoid output
        pred = int(prob >= 0.5)
        label = "High Diabetes Risk" if pred == 1 else "Low Diabetes Risk"

        # ---------------- Save to DB ----------------
        user_id = data.get("userId")

        # basic numeric values (re-use same as features)
        age = float(data.get("age", 0))
        bmi = float(data.get("bmi", 0))
        systolic = float(data.get("systolicBp", 0))
        diastolic = float(data.get("diastolicBp", 0))
        glucose = float(data.get("glucose", 0))

        # optional fields – safely convert only if provided
        pulse_raw = data.get("pulseRate") or data.get("pulse_rate")
        height_raw = data.get("height")
        weight_raw = data.get("weight")

        pulse_rate = float(pulse_raw) if pulse_raw not in (None, "", "null") else None
        height = float(height_raw) if height_raw not in (None, "", "null") else None
        weight = float(weight_raw) if weight_raw not in (None, "", "null") else None

        record = Prediction(
            user_id=user_id,
            age=age,
            gender=data.get("gender"),  # 👈 string hi rahega
            pulse_rate=pulse_rate,
            systolic_bp=systolic,
            diastolic_bp=diastolic,
            glucose=glucose,
            height=height,
            weight=weight,
            bmi=bmi,
            family_diabetes=bool(data.get("familyDiabetes")),
            hypertensive=bool(data.get("hypertensive")),
            family_hypertension=bool(data.get("familyHypertension")),
            cardiovascular_disease=bool(data.get("cardiovascularDisease")),
            stroke=bool(data.get("stroke")),
            probability=prob,
            prediction=pred,
            label=label,
        )

        db.session.add(record)
        db.session.commit()

        return jsonify(
            {
                "probability": prob,
                "prediction": pred,
                "label": label,
            }
        )

    except Exception as e:
        # Very important: print exact error in backend logs
        print("Error in /predict:", repr(e))
        return jsonify({"error": str(e)}), 400


@app.route("/history", methods=["GET"])
@cross_origin()
def history():
    """Return last 20 predictions (optionally filter by userId param)."""
    user_id = request.args.get("userId")

    query = Prediction.query
    if user_id:
        query = query.filter_by(user_id=user_id)

    records = query.order_by(Prediction.created_at.desc()).limit(20).all()

    return jsonify(
        [
            {
                "id": r.id,
                "user_id": r.user_id,
                "age": r.age,
                "gender": r.gender,
                "pulse_rate": r.pulse_rate,
                "bmi": r.bmi,
                "systolic_bp": r.systolic_bp,
                "diastolic_bp": r.diastolic_bp,
                "glucose": r.glucose,
                "height": r.height,
                "weight": r.weight,
                "family_diabetes": r.family_diabetes,
                "hypertensive": r.hypertensive,
                "family_hypertension": r.family_hypertension,
                "cardiovascular_disease": r.cardiovascular_disease,
                "stroke": r.stroke,
                "probability": r.probability,
                "prediction": r.prediction,
                "label": r.label,
                "created_at": r.created_at.isoformat(),
            }
            for r in records
        ]
    )


if __name__ == "__main__":
    with app.app_context():
        db.create_all()
        print(f"✅ Database initialised at {DB_PATH}")

    app.run(host="0.0.0.0", port=5001, debug=True)
