import { render } from "preact";
import "../style.css";
import { TownMenuPrototype } from "./index";

const root = document.getElementById("game-shell");
if (!root) throw new Error("找不到城鎮選單容器");

document.title = "城鎮選單原型｜風車鎮獵記";
render(<TownMenuPrototype />, root);
