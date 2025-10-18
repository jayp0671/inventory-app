import { useState } from "react";

export default function Test() {
  const [n, setN] = useState(0);
  return (
    <div className="card pad">
      <div>Counter: {n}</div>
      <button className="btn" onClick={() => setN(n + 1)}>+1</button>
    </div>
  );
}
