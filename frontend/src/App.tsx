import { Routes, Route } from "react-router-dom";

function App() {
  return (
    <Routes>
      <Route path="/" element={<div>Dashboard</div>} />
      <Route path="/transactions" element={<div>Transactions</div>} />
      <Route path="/budgets" element={<div>Budgets</div>} />
      <Route path="/ask-flux" element={<div>Ask Flux</div>} />
      <Route path="/settings" element={<div>Settings</div>} />
    </Routes>
  );
}

export default App;