import {
  BookImage, Bone, Box, Boxes, Clapperboard, Gamepad2, Grid3X3, History, Images, Map,
  Sparkles, House, WandSparkles, Blocks, Paintbrush,
} from "lucide-svelte";

// Keep the established numeric shortcuts even when a tool moves out of the sidebar.
export const mainTools = [
  { id: "home", label: "Home", icon: House, key: "0" },
  { id: "chat", label: "Create", icon: WandSparkles, key: "1" },
  { id: "sprites", label: "Sprites", icon: Images, key: "2" },
  { id: "turntable", label: "Turntable", icon: Box, key: "T" },
  { id: "rig", label: "Rig", icon: Bone, key: "5" },
  { id: "animate", label: "Animate", icon: Clapperboard, key: "4" },
  { id: "play", label: "Playground", icon: Gamepad2, key: "" },
  { id: "sheets", label: "Sprite sheets", icon: Grid3X3, key: "8" },
];
export const moreTools = [
  { id: "references", label: "References", icon: BookImage, key: "3", detail: "Manage images for generation" },
  { id: "arts", label: "Art styles", icon: Paintbrush, key: "", detail: "Set the look of your project" },
  { id: "vfx", label: "Effects", icon: Sparkles, key: "7", detail: "Build particle animations" },
  { id: "terrain", label: "Terrain", icon: Map, key: "6", detail: "Prepare tile sets for Godot" },
  { id: "packs", label: "Packs", icon: Boxes, key: "9", detail: "Browse related assets together" },
  { id: "sessions", label: "Generation history", icon: History, key: "", detail: "Revisit previous results" },
  { id: "skills", label: "Skills", icon: Blocks, key: "", detail: "Edit instructions for your agent" },
];
