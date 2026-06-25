import React, { useState } from "react";
import "./styles/Calendar.css";

function Calendar() {
  const [currentDate, setCurrentDate] = useState(new Date());

  const month = currentDate.toLocaleString("default", { month: "long" });
  const year = currentDate.getFullYear();

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(currentDate);
    date.setDate(currentDate.getDate() - 3 + i); // Show 3 before & 3 after
    return date;
  });

  const goToPrevMonth = () => {
    setCurrentDate(new Date(currentDate.setMonth(currentDate.getMonth() - 1)));
  };

  const goToNextMonth = () => {
    setCurrentDate(new Date(currentDate.setMonth(currentDate.getMonth() + 1)));
  };

  const today = new Date().toDateString();

  return (
    <div className="calendar-container">
      <div className="calendar-header">
        <button onClick={goToPrevMonth}>&lt;</button>
        <span>{month} {year}</span>
        <button onClick={goToNextMonth}>&gt;</button>
      </div>
      <div className="calendar-days">
        {days.map((date, idx) => (
          <div
            key={idx}
            className={`calendar-day ${
              date.toDateString() === today ? "active" : ""
            }`}
          >
            <p>{date.toLocaleDateString("default", { weekday: "short" })}</p>
            <span>{date.getDate()}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default Calendar;
