import React, { useState } from "react";
import CalendarView from "../CalendarView";
import TimeCalendar from "./TimeCalendar";

// The time grid first; the old month view stays one tap away.
const CalendarTab = ({ user }) => {
  const [month, setMonth] = useState(false);
  if (!month) return <TimeCalendar user={user} onMonth={() => setMonth(true)} />;
  return (
    <div>
      <button onClick={() => setMonth(false)} className="mb-3 rounded-lg px-2 py-1 text-sm font-medium text-primary hover:bg-muted">
        ‹ Back to days
      </button>
      <CalendarView user={user} />
    </div>
  );
};

export default CalendarTab;
