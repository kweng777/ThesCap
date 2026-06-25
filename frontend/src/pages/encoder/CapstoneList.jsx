import React, { useEffect, useState } from "react";
import axios from "axios";
import "./styles/capstoneList.css";

function CapstoneList() {
  const [capstones, setCapstones] = useState([]);
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [program, setProgram] = useState("");

  useEffect(() => {
    fetchCapstones();
  }, []);

  const fetchCapstones = async () => {
    try {
      const res = await axios.get("http://localhost:5000/api/projects?type=capstone");
      setCapstones(res.data);
    } catch (err) {
      console.error("Error fetching capstones:", err);
    }
  };

  // Filtering
  const filtered = capstones.filter((item) => {
    return (
      item.title.toLowerCase().includes(search.toLowerCase()) &&
      (year ? item.published_date.startsWith(year) : true) &&
      (program ? item.program === program : true)
    );
  });

  const handleEdit = (id) => {
    alert(`Edit Capstone ID: ${id}`);
    // implement your edit logic
  };

  const handleDelete = (id) => {
    if (window.confirm("Are you sure you want to delete this capstone?")) {
      alert(`Delete Capstone ID: ${id}`);
      // implement your delete logic
    }
  };

  return (
    <div className="list-container">
      <h2>Capstone List</h2>

      <div className="filter-bar">
        <input
          type="text"
          placeholder="Search by title..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">All Years</option>
          <option value="2025">2025</option>
          <option value="2024">2024</option>
          <option value="2023">2023</option>
        </select>
        <select value={program} onChange={(e) => setProgram(e.target.value)}>
          <option value="">All Programs</option>
          <option value="BSIT">BSIT</option>
        </select>
      </div>

      <table>
        <thead>
          <tr>
            <th>Title</th>
            <th>Author</th>
            <th>Program</th>
            <th>Published Date</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {filtered.length > 0 ? (
            filtered.map((c) => (
              <tr key={c.id}>
                <td>{c.title}</td>
                <td>{c.author}</td>
                <td>{c.program}</td>
                <td>{c.published_date?.split("T")[0]}</td>
                <td>
                  <button className="edit-btn" onClick={() => handleEdit(c.id)}>Edit</button>
                  <button className="delete-btn" onClick={() => handleDelete(c.id)}>Delete</button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan="5">No records found.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default CapstoneList;
