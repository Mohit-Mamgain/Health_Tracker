import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

import { useUser } from "@/integrations/supabase/useUser";
import { supabase } from "@/integrations/supabase/client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

import { useToast } from "@/hooks/use-toast";
import HealthRecommendations from "@/components/HealthRecommendations";

interface AssessmentData {
  age: number;
  gender: string;
  pulseRate: number;
  systolicBp: number;
  diastolicBp: number;
  glucose: number;
  height: number;
  weight: number;
  familyDiabetes: boolean;
  hypertensive: boolean;
  familyHypertension: boolean;
  cardiovascularDisease: boolean;
  stroke: boolean;
}

const Assessment = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const user = useUser();

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const [formData, setFormData] = useState<AssessmentData>({
    age: 0,
    gender: "",
    pulseRate: 0,
    systolicBp: 0,
    diastolicBp: 0,
    glucose: 0,
    height: 0,
    weight: 0,
    familyDiabetes: false,
    hypertensive: false,
    familyHypertension: false,
    cardiovascularDisease: false,
    stroke: false,
  });

  /* -----------------------------------------------------------------------
     BMI CALCULATION
  ----------------------------------------------------------------------- */
  const calculateBMI = () => {
    if (formData.height > 0 && formData.weight > 0) {
      const h = formData.height / 100;
      return Number((formData.weight / (h * h)).toFixed(1));
    }
    return 0;
  };

  /* -----------------------------------------------------------------------
     MANUAL RISK SCORE LOGIC
  ----------------------------------------------------------------------- */
  const calculateRiskScore = () => {
    let score = 0;
    const bmi = calculateBMI();

    if (formData.age >= 45) score += 15;
    else if (formData.age >= 35) score += 10;

    if (bmi >= 30) score += 20;
    else if (bmi >= 25) score += 10;

    if (formData.glucose >= 126) score += 25;
    else if (formData.glucose >= 100) score += 15;

    if (formData.systolicBp >= 140 || formData.diastolicBp >= 90) score += 15;
    else if (formData.systolicBp >= 130) score += 10;

    if (formData.familyDiabetes) score += 15;
    if (formData.familyHypertension) score += 5;
    if (formData.hypertensive) score += 10;
    if (formData.cardiovascularDisease) score += 10;
    if (formData.stroke) score += 5;

    return Math.min(score, 100);
  };

  const getRiskLevel = (score: number) => {
    if (score >= 60) return "High";
    if (score >= 30) return "Moderate";
    return "Low";
  };

  /* -----------------------------------------------------------------------
     CALL FASTAPI ML MODEL
  ----------------------------------------------------------------------- */
  async function getMLPrediction(bmi: number) {
    try {
      const res = await fetch("http://localhost:8000/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age: formData.age,
          gender: formData.gender,
          pulse_rate: formData.pulseRate,
          systolic_bp: formData.systolicBp,
          diastolic_bp: formData.diastolicBp,
          glucose: formData.glucose,
          height: formData.height,
          weight: formData.weight,
          bmi,
          family_diabetes: formData.familyDiabetes,
          hypertensive: formData.hypertensive,
          family_hypertension: formData.familyHypertension,
          cardiovascular_disease: formData.cardiovascularDisease,
          stroke: formData.stroke,
        }),
      });

      if (!res.ok) return null;
      const data = await res.json();
      return data.prediction; // 0 or 1
    } catch {
      return null;
    }
  }

  /* -----------------------------------------------------------------------
     SAVE TO SUPABASE
  ----------------------------------------------------------------------- */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (!user) {
      toast({ title: "Not logged in!", variant: "destructive" });
      return;
    }

    const bmi = calculateBMI();
    const score = calculateRiskScore();
    const riskLevel = getRiskLevel(score);
    const mlPrediction = await getMLPrediction(bmi);

    /* SAVE new assessment — DO NOT upsert */
    const { error } = await supabase.from("health_assessments").insert({
      user_id: user.id,
      age: formData.age,
      gender: formData.gender,
      pulse_rate: formData.pulseRate,
      systolic_bp: formData.systolicBp,
      diastolic_bp: formData.diastolicBp,
      glucose: formData.glucose,
      height: formData.height,
      weight: formData.weight,
      bmi,
      family_diabetes: formData.familyDiabetes,
      hypertensive: formData.hypertensive,
      family_hypertension: formData.familyHypertension,
      cardiovascular_disease: formData.cardiovascularDisease,
      stroke: formData.stroke,
      risk_score: score,
      risk_level: riskLevel,
      ml_prediction: mlPrediction,
      assessment_complete: true,
    });

    if (error) {
      toast({ title: "Save Error", description: error.message, variant: "destructive" });
      setLoading(false);
      return;
    }

    setResult({ riskLevel, score });

    toast({
      title: "Assessment Saved 🎉",
      description: `Your risk level: ${riskLevel}`,
    });

    setTimeout(() => navigate("/dashboard"), 800);
    setLoading(false);
  };

  return (
    <div className="min-h-screen p-6">
      <h1 className="text-3xl font-bold mb-6">Diabetes Risk Assessment</h1>

      <form onSubmit={handleSubmit} className="space-y-6 max-w-3xl">
        {/* PERSONAL INFO */}
        <Card>
          <CardHeader><CardTitle>Personal Information</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
            <InputField label="Age" value={formData.age} change={(v) => setFormData({ ...formData, age: v })} />

            <div>
              <Label>Gender</Label>
              <select
                className="border p-2 rounded w-full"
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
              >
                <option value="">Select</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </div>
          </CardContent>
        </Card>

        {/* VITALS */}
        <Card>
          <CardHeader><CardTitle>Vital Signs</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
            <InputField label="Pulse Rate" value={formData.pulseRate} change={(v) => setFormData({ ...formData, pulseRate: v })} />
            <InputField label="Glucose" value={formData.glucose} change={(v) => setFormData({ ...formData, glucose: v })} />
            <InputField label="Systolic BP" value={formData.systolicBp} change={(v) => setFormData({ ...formData, systolicBp: v })} />
            <InputField label="Diastolic BP" value={formData.diastolicBp} change={(v) => setFormData({ ...formData, diastolicBp: v })} />
          </CardContent>
        </Card>

        {/* BODY */}
        <Card>
          <CardHeader><CardTitle>Body Measurements</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-3 gap-4">
            <InputField label="Height (cm)" value={formData.height} change={(v) => setFormData({ ...formData, height: v })} />
            <InputField label="Weight (kg)" value={formData.weight} change={(v) => setFormData({ ...formData, weight: v })} />
            <div>
              <Label>BMI</Label>
              <p className="border p-2 rounded">{calculateBMI()}</p>
            </div>
          </CardContent>
        </Card>

        {/* MEDICAL HISTORY */}
        <Card>
          <CardHeader><CardTitle>Medical History</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <SwitchRow label="Family Diabetes" value={formData.familyDiabetes} change={(v) => setFormData({ ...formData, familyDiabetes: v })} />
            <SwitchRow label="Family Hypertension" value={formData.familyHypertension} change={(v) => setFormData({ ...formData, familyHypertension: v })} />
            <SwitchRow label="Hypertensive" value={formData.hypertensive} change={(v) => setFormData({ ...formData, hypertensive: v })} />
            <SwitchRow label="Cardiovascular Disease" value={formData.cardiovascularDisease} change={(v) => setFormData({ ...formData, cardiovascularDisease: v })} />
            <SwitchRow label="History of Stroke" value={formData.stroke} change={(v) => setFormData({ ...formData, stroke: v })} />
          </CardContent>
        </Card>

        <Button className="w-full" type="submit" disabled={loading}>
          {loading ? "Saving..." : "Submit Assessment"}
        </Button>
      </form>

      {result && (
        <div className="mt-8">
          <Card>
            <CardContent className="p-6">
              <h3 className="text-2xl font-bold">Risk Level: {result.riskLevel}</h3>
              <p>Score: {result.score}/100</p>
            </CardContent>
          </Card>

          <HealthRecommendations
            riskLevel={result.riskLevel}
            riskScore={result.score}
            factors={{}}
          />
        </div>
      )}
    </div>
  );
};

export default Assessment;

const InputField = ({ label, value, change }) => (
  <div>
    <Label>{label}</Label>
    <Input type="number" value={value} onChange={(e) => change(Number(e.target.value))} />
  </div>
);

const SwitchRow = ({ label, value, change }) => (
  <div className="flex justify-between items-center p-3 border rounded">
    <Label>{label}</Label>
    <Switch checked={value} onCheckedChange={change} />
  </div>
);
