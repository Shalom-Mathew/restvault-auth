import express from "express";
import cors from "cors";
import authRoutes from "./routes/authRoutes.js";

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:3000", credentials: true }));
app.use(express.json({ limit: "10kb" }));

app.use("/api/auth", authRoutes);

app.get("/", (req, res) => {
  res.send("RestVault Auth Server is Running 🚀");
});

app.use((req, res) => res.status(404).json({ message: "Not found" }));

// JSON errors only: never send stack traces to the client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON body" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body too large" });
  }
  console.error("❌ Server error:", err);
  return res.status(500).json({ message: "Internal server error" });
});

export default app;
