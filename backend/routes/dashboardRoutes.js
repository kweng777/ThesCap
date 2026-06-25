import express from "express";
import { getDailyVisits, getTotals, getYearlyVisits } from "../controllers/dashboard.js";

const router = express.Router();

router.get("/daily-visits", getDailyVisits);
router.get("/totals", getTotals);
router.get("/yearly-visits", getYearlyVisits);

export default router;
