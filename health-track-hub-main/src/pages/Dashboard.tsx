import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Droplets, Scale, Heart, Activity } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from "recharts";

import Navbar from "@/components/Navbar";
import { supabase } from "@/integrations/supabase/client";

const Dashboard = () => {
  const navigate = useNavigate();

  const [userName, setUserName] = useState("Patient");
  const [hasAssessmentData, setHasAssessmentData] = useState(false);
  const [latest, setLatest] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const fetchDashboardData = async () => {
    // 1. Get logged in user
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user) return;

    const user_id = auth.user.id;

    // Get profile name
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user_id)
      .single();

    if (profile?.full_name) setUserName(profile.full_name);

    // 2. Fetch health assessment history
    const { data, error } = await supabase
      .from("health_assessments")
      .select("*")
      .eq("user_id", user_id)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Dashboard Fetch Error:", error);
      return;
    }

    if (data && data.length > 0) {
      setHasAssessmentData(true);
      setHistory(data);
      setLatest(data[data.length - 1]); // last row = latest assessment
    }
  };

  const handleAssessmentRedirect = () => navigate("/assessment");
  const handleLogout = () => navigate("/");

  // CHART DATA
  const glucoseHistory = history.map(item => ({
    date: item.created_at.slice(0, 10),
    value: item.glucose,
  }));

  const bmiHistory = history.map(item => ({
    date: item.created_at.slice(0, 10),
    value: item.bmi,
  }));

  const bpHistory = history.map(item => ({
    date: item.created_at.slice(0, 10),
    systolic: item.systolic_bp,
    diastolic: item.diastolic_bp,
  }));

  return (
    <div className="min-h-screen bg-background">
      <Navbar isAuthenticated onLogout={handleLogout} />

      <div className="container py-8">
        <h1 className="text-3xl font-bold">Welcome back, {userName}</h1>
        <p className="text-muted-foreground mb-8">Here's an overview of your health metrics</p>

        {/* Stats Section */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
          <StatCard 
            title="Latest Glucose"
            value={hasAssessmentData ? latest?.glucose : "N/A"}
            unit="mg/dL"
            icon={Droplets}
            onClick={handleAssessmentRedirect}
          />

          <StatCard 
            title="Current BMI"
            value={hasAssessmentData ? latest?.bmi : "N/A"}
            unit="kg/m²"
            icon={Scale}
            onClick={handleAssessmentRedirect}
          />

          <StatCard 
            title="Blood Pressure"
            value={hasAssessmentData ? `${latest?.systolic_bp}/${latest?.diastolic_bp}` : "N/A"}
            unit="mmHg"
            icon={Heart}
            onClick={handleAssessmentRedirect}
          />

          <StatCard 
            title="Risk Score"
            value={hasAssessmentData ? latest?.risk_score : "N/A"}
            unit="/100"
            icon={Activity}
            onClick={handleAssessmentRedirect}
          />
        </div>

        {/* Charts */}
        <div className="grid gap-6 lg:grid-cols-2">
          
          {/* Glucose Trend */}
          <ChartCard title="Glucose Trends" description="Fasting glucose levels over time">
            <LineChartComponent data={glucoseHistory} dataKey="value" />
          </ChartCard>

          {/* BMI Trend */}
          <ChartCard title="BMI History" description="Body mass index over time">
            <BarChartComponent data={bmiHistory} dataKey="value" />
          </ChartCard>

          {/* Blood Pressure */}
          <ChartCard title="Blood Pressure" description="Systolic & Diastolic over time">
            <LineChartBP data={bpHistory} />
          </ChartCard>
        </div>
      </div>
    </div>
  );
};


/* ---------- Reusable Components ---------- */

const StatCard = ({ title, value, unit, icon: Icon, onClick }) => (
  <Card className="cursor-pointer" onClick={onClick}>
    <CardContent className="p-6">
      <div className="flex justify-between">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
      </div>
      <p className="text-2xl font-bold mt-4">
        {value} <span className="text-sm text-muted-foreground">{unit}</span>
      </p>
      <p className="text-sm text-muted-foreground">{title}</p>
    </CardContent>
  </Card>
);


const ChartCard = ({ title, description, children }) => (
  <Card>
    <CardHeader>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{description}</CardDescription>
    </CardHeader>
    <CardContent>
      <div className="h-[300px]">{children}</div>
    </CardContent>
  </Card>
);


const LineChartComponent = ({ data, dataKey }) => (
  <ResponsiveContainer width="100%" height="100%">
    <LineChart data={data}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="date" />
      <YAxis />
      <Tooltip />
      <Line type="monotone" dataKey={dataKey} stroke="hsl(var(--primary))" strokeWidth={2} />
    </LineChart>
  </ResponsiveContainer>
);

const BarChartComponent = ({ data, dataKey }) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={data}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="date" />
      <YAxis />
      <Tooltip />
      <Bar dataKey={dataKey} fill="hsl(var(--primary))" />
    </BarChart>
  </ResponsiveContainer>
);

const LineChartBP = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <LineChart data={data}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey="date" />
      <YAxis />
      <Tooltip />
      <Line dataKey="systolic" stroke="red" strokeWidth={2} />
      <Line dataKey="diastolic" stroke="blue" strokeWidth={2} />
    </LineChart>
  </ResponsiveContainer>
);

export default Dashboard;
