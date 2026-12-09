import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import "./style.css";

// 启动恢复主题（mount 前设置避免闪烁；docs/00 14.2）
const savedTheme = localStorage.getItem("pw-theme");
if (savedTheme && savedTheme !== "default") {
  document.documentElement.setAttribute("data-theme", savedTheme);
}

createApp(App).use(createPinia()).mount("#app");