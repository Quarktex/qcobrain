// One browser global with everything the qcobrain UI uses, so ui/*.js needs no bundler.
// Rebuild with `npm run build:vendor` (see vendor-src/README.md).
import * as React from "react";
import * as ReactDOM from "react-dom";
import { createRoot } from "react-dom/client";
import htm from "htm";
import * as UI from "@openuidev/react-ui";
import * as GenUI from "@openuidev/react-ui/genui-lib";
import * as Lang from "@openuidev/react-lang";
import {
  MessageSquare, Plug, Boxes, Repeat, Workflow, Brain, Settings, Inbox, ShieldCheck, ShieldAlert,
  Zap, Play, Pause, Check, X, ExternalLink, RefreshCw, KeyRound, Cpu, Laptop, Cloud, Search,
  FileText, Link, Plus, Trash2, Clock, CircleCheck, CircleAlert, CircleDashed, Terminal, Copy,
  ArrowRight, Sparkles, BookOpen, Activity, Download, Power,
} from "lucide-react";
import "@openuidev/react-ui/layered/styles/index.css";

const html = htm.bind(React.createElement);
const icons = {
  MessageSquare, Plug, Boxes, Repeat, Workflow, Brain, Settings, Inbox, ShieldCheck, ShieldAlert,
  Zap, Play, Pause, Check, X, ExternalLink, RefreshCw, KeyRound, Cpu, Laptop, Cloud, Search,
  FileText, Link, Plus, Trash2, Clock, CircleCheck, CircleAlert, CircleDashed, Terminal, Copy,
  ArrowRight, Sparkles, BookOpen, Activity, Download, Power,
};
window.__QCO = { React, ReactDOM, createRoot, html, UI, GenUI, Lang, icons };
