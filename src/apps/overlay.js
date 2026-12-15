import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const overlayScript = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, System.Web.Extensions

$code = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

public class DshDesktopOverlayForm : Form {
    private const int WS_EX_LAYERED = 0x80000;
    private const int WS_EX_TRANSPARENT = 0x20;
    private const int WS_EX_TOOLWINDOW = 0x80;
    private const int WS_EX_TOPMOST = 0x8;
    private const int WS_EX_NOACTIVATE = 0x08000000;
    private const int SW_SHOWNOACTIVATE = 4;
    private const int SW_HIDE = 0;
    private const byte AC_SRC_OVER = 0;
    private const byte AC_SRC_ALPHA = 1;
    private const int ULW_ALPHA = 2;

    [StructLayout(LayoutKind.Sequential)] private struct POINT { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] private struct SIZE { public int cx, cy; }
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    private struct BLENDFUNCTION { public byte BlendOp, BlendFlags, SourceConstantAlpha, AlphaFormat; }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr hdcDst, ref POINT pptDst, ref SIZE psize, IntPtr hdcSrc, ref POINT pptSrc, int crKey, ref BLENDFUNCTION pblend, int dwFlags);
    [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hWnd);
    [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateCompatibleDC(IntPtr hDC);
    [DllImport("gdi32.dll")] private static extern bool DeleteDC(IntPtr hdc);
    [DllImport("gdi32.dll")] private static extern IntPtr SelectObject(IntPtr hDC, IntPtr hObject);
    [DllImport("gdi32.dll")] private static extern bool DeleteObject(IntPtr hObject);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] private static extern IntPtr SetProcessDpiAwarenessContext(IntPtr value);

    private readonly System.Windows.Forms.Timer animTimer;
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private bool overlayVisible = false;
    private bool darkTheme = false;
    private string status = "running";
    private string pattern = "pulse";
    private string appLabel = "";
    private string actionLabel = "";
    private string stepText = "";
    private string badgeText = "";
    private string foregroundNotice = "";
    private float targetProgress = -1f;
    private float displayProgress = 0f;
    private RectangleF? targetBounds = null;
    private RectangleF? displayBounds = null;
    private PointF? cursorStart = null;
    private PointF? cursorTarget = null;
    private PointF? cursorPos = null;
    private DateTime cursorMoveAt = DateTime.MinValue;
    private PointF? ripplePos = null;
    private DateTime rippleAt = DateTime.MinValue;
    private PointF? dragFrom = null;
    private PointF? dragTo = null;
    private DateTime shownAt = DateTime.UtcNow;
    private DateTime lastUpdate = DateTime.UtcNow;
    private DateTime hiddenSince = DateTime.UtcNow;
    private Rectangle screenRect = Screen.PrimaryScreen.Bounds;

    public DshDesktopOverlayForm() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { try { SetProcessDPIAware(); } catch {} }
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        Bounds = screenRect;
        darkTheme = ReadDarkTheme();

        animTimer = new System.Windows.Forms.Timer();
        animTimer.Interval = 220; // Adaptive: 33ms during transitions/motion, 220ms steady/waiting
        animTimer.Tick += (s, e) => OnTick();
        animTimer.Start();
    }

    public void StartReader() {
        var reader = new Thread(ReadLoop) { IsBackground = true };
        reader.Start();
    }

    protected override CreateParams CreateParams {
        get {
            var cp = base.CreateParams;
            cp.ExStyle |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE;
            return cp;
        }
    }

    protected override bool ShowWithoutActivation { get { return true; } }

    private static float Clamp01(float v) { return v < 0f ? 0f : (v > 1f ? 1f : v); }
    private static float EaseOutCubic(float t) { t = Clamp01(t); float inv = 1f - t; return 1f - inv * inv * inv; }
    private static float EaseOutBack(float t) {
        t = Clamp01(t);
        const float c1 = 1.45f;
        const float c3 = c1 + 1f;
        float u = t - 1f;
        return 1f + c3 * u * u * u + c1 * u * u;
    }
    private static float EaseInOutSine(float t) { t = Clamp01(t); return (float)(-(Math.Cos(Math.PI * t) - 1.0) / 2.0); }

    private static bool ReadDarkTheme() {
        try {
            using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")) {
                if (key != null) {
                    var val = key.GetValue("AppsUseLightTheme");
                    if (val is int) return ((int)val) == 0;
                }
            }
        } catch {}
        return false;
    }

    private void ReadLoop() {
        try {
            string line;
            while ((line = Console.ReadLine()) != null) {
                var captured = line;
                if (IsDisposed) break;
                try { BeginInvoke((Action)(() => HandleCommand(captured))); } catch { break; }
            }
        } catch {}
        try { BeginInvoke((Action)(() => Application.Exit())); } catch {}
    }

    private static int? GetInt(Dictionary<string, object> d, string key) {
        if (d == null || !d.ContainsKey(key) || d[key] == null) return null;
        try { return Convert.ToInt32(d[key]); } catch { return null; }
    }

    private static float? GetFloat(Dictionary<string, object> d, string key) {
        if (d == null || !d.ContainsKey(key) || d[key] == null) return null;
        try { return Convert.ToSingle(d[key]); } catch { return null; }
    }

    private static string GetStr(Dictionary<string, object> d, string key) {
        if (d == null || !d.ContainsKey(key) || d[key] == null) return "";
        return Convert.ToString(d[key]) ?? "";
    }

    private static string ResolvePattern(string rawPattern, string curStatus) {
        if (!string.IsNullOrEmpty(rawPattern)) {
            var p = rawPattern.Trim().ToLowerInvariant();
            if (p == "scan" || p == "pulse" || p == "flow" || p == "waiting" || p == "completed" || p == "failed") return p;
            if (p == "cancelled") return "failed";
        }
        if (curStatus == "waiting") return "waiting";
        if (curStatus == "completed") return "completed";
        if (curStatus == "failed" || curStatus == "cancelled") return "failed";
        return "pulse";
    }

    private static float GetMatrixDotIntensity(string pat, int row, int col, long step) {
        if (pat == "completed") {
            bool lit = (row == 1 && col == 0) || (row == 2 && col == 1) || (row == 1 && col == 2) || (row == 0 && col == 2);
            return lit ? 1.0f : 0.14f;
        }
        if (pat == "failed") {
            bool lit = (row == col) || (row + col == 2);
            return lit ? 1.0f : 0.14f;
        }
        if (pat == "waiting") {
            if (col != 1) return 0.12f;
            int phase = (int)(step % 4L);
            if (phase == 0) return row == 0 ? 1.0f : (row == 1 ? 0.88f : 0.34f);
            if (phase == 1) return 1.0f;
            if (phase == 2) return row == 2 ? 0.96f : (row == 0 ? 0.62f : 0.52f);
            return 0.42f;
        }
        if (pat == "scan") {
            int phase = (int)(step % 4L);
            int activeCol = phase == 3 ? 1 : phase;
            int dist = Math.Abs(col - activeCol);
            if (dist == 0) return 1.0f;
            if (dist == 1) return 0.42f;
            return 0.15f;
        }
        if (pat == "flow") {
            int diag = row + col; // 0..4
            int phase = (int)(step % 5L);
            int dist = (phase - diag + 5) % 5;
            if (dist == 0) return 1.0f;
            if (dist == 1) return 0.62f;
            if (dist == 2) return 0.28f;
            return 0.14f;
        }
        // Default: "pulse" (diagonal + center heartbeat)
        bool isCenter = (row == 1 && col == 1);
        bool isCorner = (row != 1 && col != 1);
        int pPhase = (int)(step % 4L);
        if (pPhase == 0) return isCenter ? 1.0f : (isCorner ? 0.36f : 0.15f);
        if (pPhase == 1) return isCenter ? 1.0f : (isCorner ? 0.94f : 0.38f);
        if (pPhase == 2) return isCenter ? 0.74f : (isCorner ? 0.30f : 0.62f);
        return isCenter ? 0.54f : 0.15f;
    }

    private void UpdateTimerInterval(DateTime now) {
        int desired = 220;
        if (overlayVisible) {
            bool enterActive = (now - shownAt).TotalMilliseconds < 280.0;
            bool boundsLerp = false;
            if (targetBounds.HasValue && displayBounds.HasValue) {
                var a = displayBounds.Value;
                var b = targetBounds.Value;
                boundsLerp = Math.Abs(b.X - a.X) > 0.75f || Math.Abs(b.Y - a.Y) > 0.75f
                    || Math.Abs(b.Width - a.Width) > 0.75f || Math.Abs(b.Height - a.Height) > 0.75f;
            }
            bool progressLerp = targetProgress >= 0f && Math.Abs(targetProgress - displayProgress) >= 0.005f;
            bool cursorGlide = cursorTarget.HasValue && cursorStart.HasValue && (now - cursorMoveAt).TotalMilliseconds < 300.0;
            bool rippleActive = ripplePos.HasValue && (now - rippleAt).TotalMilliseconds < 750.0;
            bool dragActive = dragFrom.HasValue && dragTo.HasValue;
            if (enterActive || boundsLerp || progressLerp || cursorGlide || rippleActive || dragActive) {
                desired = 33;
            }
        }
        if (animTimer.Interval != desired) animTimer.Interval = desired;
    }

    private void HandleCommand(string line) {
        if (string.IsNullOrWhiteSpace(line)) return;
        Dictionary<string, object> msg;
        try { msg = json.Deserialize<Dictionary<string, object>>(line); } catch { return; }
        if (msg == null) return;
        var type = GetStr(msg, "type");
        if (type == "quit") {
            Application.Exit();
            return;
        }
        if (type == "hide") {
            HideOverlay();
            if (msg.ContainsKey("sync") && Convert.ToBoolean(msg["sync"])) {
                Application.DoEvents();
                Console.WriteLine("{\"hidden\":true}");
                Console.Out.Flush();
            }
            return;
        }
        if (type == "show") {
            darkTheme = ReadDarkTheme();
            status = GetStr(msg, "status");
            if (string.IsNullOrEmpty(status)) status = "running";
            pattern = ResolvePattern(GetStr(msg, "pattern"), status);
            appLabel = GetStr(msg, "app");
            actionLabel = GetStr(msg, "action");
            foregroundNotice = GetStr(msg, "foregroundNotice");
            var stepIndex = GetInt(msg, "stepIndex");
            var stepTotal = GetInt(msg, "stepTotal");
            var rawProgress = GetFloat(msg, "progress");
            if (status == "completed") {
                targetProgress = 1f;
            } else if (rawProgress.HasValue && rawProgress.Value >= 0f) {
                targetProgress = Clamp01(rawProgress.Value);
            } else if (stepIndex.HasValue && stepTotal.HasValue && stepTotal.Value > 1) {
                targetProgress = Clamp01((stepIndex.Value - 0.35f) / (float)stepTotal.Value);
            } else {
                targetProgress = -1f;
            }
            stepText = (stepIndex.HasValue && stepTotal.HasValue && stepTotal.Value > 1)
                ? (stepIndex.Value + "/" + stepTotal.Value)
                : "";
            badgeText = GetStr(msg, "keyBadge");

            var boundsObj = msg.ContainsKey("bounds") ? msg["bounds"] as Dictionary<string, object> : null;
            if (boundsObj != null) {
                var bx = GetInt(boundsObj, "x");
                var by = GetInt(boundsObj, "y");
                var bw = GetInt(boundsObj, "width");
                var bh = GetInt(boundsObj, "height");
                if (bx.HasValue && by.HasValue && bw.HasValue && bh.HasValue && bw.Value >= 64 && bh.Value >= 32 && bx.Value > -30000 && by.Value > -30000) {
                    var rect = new RectangleF(bx.Value, by.Value, bw.Value, bh.Value);
                    targetBounds = rect;
                    if (!displayBounds.HasValue) displayBounds = rect;
                    screenRect = Screen.FromRectangle(Rectangle.Round(rect)).Bounds;
                } else {
                    targetBounds = null;
                    displayBounds = null;
                    screenRect = Screen.PrimaryScreen.Bounds;
                }
            } else {
                targetBounds = null;
                displayBounds = null;
                screenRect = Screen.PrimaryScreen.Bounds;
            }

            var cursorObj = msg.ContainsKey("cursor") ? msg["cursor"] as Dictionary<string, object> : null;
            if (cursorObj != null) {
                var cx = GetInt(cursorObj, "x");
                var cy = GetInt(cursorObj, "y");
                if (cx.HasValue && cy.HasValue) {
                    var nextPt = new PointF(cx.Value, cy.Value);
                    cursorStart = cursorPos.HasValue ? cursorPos.Value : nextPt;
                    cursorTarget = nextPt;
                    cursorMoveAt = DateTime.UtcNow;
                    if (!cursorPos.HasValue) cursorPos = nextPt;
                }
            } else if (msg.ContainsKey("clearCursor") && Convert.ToBoolean(msg["clearCursor"])) {
                cursorStart = null;
                cursorTarget = null;
                cursorPos = null;
            }

            var clickObj = msg.ContainsKey("click") ? msg["click"] as Dictionary<string, object> : null;
            if (clickObj != null) {
                var rx = GetInt(clickObj, "x");
                var ry = GetInt(clickObj, "y");
                if (rx.HasValue && ry.HasValue) {
                    ripplePos = new PointF(rx.Value, ry.Value);
                    rippleAt = DateTime.UtcNow;
                }
            }

            var dragObj = msg.ContainsKey("drag") ? msg["drag"] as Dictionary<string, object> : null;
            if (dragObj != null) {
                var fx = GetInt(dragObj, "fromX");
                var fy = GetInt(dragObj, "fromY");
                var tx = GetInt(dragObj, "toX");
                var ty = GetInt(dragObj, "toY");
                if (fx.HasValue && fy.HasValue && tx.HasValue && ty.HasValue) {
                    dragFrom = new PointF(fx.Value, fy.Value);
                    dragTo = new PointF(tx.Value, ty.Value);
                } else {
                    dragFrom = null;
                    dragTo = null;
                }
            } else {
                dragFrom = null;
                dragTo = null;
            }

            var now = DateTime.UtcNow;
            lastUpdate = now;
            if (!overlayVisible) {
                overlayVisible = true;
                shownAt = now;
                displayProgress = targetProgress >= 0f ? Math.Max(0.08f, targetProgress * 0.4f) : 0f;
                ShowWindow(Handle, SW_SHOWNOACTIVATE);
            }
            UpdateTimerInterval(now);
            RenderFrame();
            if (msg.ContainsKey("sync") && Convert.ToBoolean(msg["sync"])) {
                Console.WriteLine("{\"shown\":true}");
                Console.Out.Flush();
            }
        }
    }

    private void HideOverlay() {
        overlayVisible = false;
        hiddenSince = DateTime.UtcNow;
        pattern = "pulse";
        cursorStart = null;
        cursorTarget = null;
        cursorPos = null;
        ripplePos = null;
        dragFrom = null;
        dragTo = null;
        displayBounds = null;
        foregroundNotice = "";
        UpdateTimerInterval(hiddenSince);
        ShowWindow(Handle, SW_HIDE);
    }

    private void OnTick() {
        var now = DateTime.UtcNow;
        if (!overlayVisible) {
            if ((now - hiddenSince).TotalSeconds > 30) Application.Exit();
            return;
        }
        double watchdogSeconds = (status == "waiting") ? 300.0 : 30.0;
        if ((now - lastUpdate).TotalSeconds > watchdogSeconds) {
            HideOverlay();
            return;
        }
        if (targetBounds.HasValue && displayBounds.HasValue) {
            var a = displayBounds.Value;
            var b = targetBounds.Value;
            if (Math.Abs(b.X - a.X) <= 0.75f && Math.Abs(b.Y - a.Y) <= 0.75f
                && Math.Abs(b.Width - a.Width) <= 0.75f && Math.Abs(b.Height - a.Height) <= 0.75f) {
                displayBounds = b;
            } else {
                float k = 0.36f; // smooth nonlinear exponential approach at ~30fps
                displayBounds = new RectangleF(
                    a.X + (b.X - a.X) * k,
                    a.Y + (b.Y - a.Y) * k,
                    a.Width + (b.Width - a.Width) * k,
                    a.Height + (b.Height - a.Height) * k);
            }
        }
        if (targetProgress >= 0f) {
            if (Math.Abs(targetProgress - displayProgress) < 0.005f) {
                displayProgress = targetProgress;
            } else {
                displayProgress += (targetProgress - displayProgress) * 0.30f;
            }
        }
        if (cursorTarget.HasValue && cursorStart.HasValue) {
            float elapsed = (float)(now - cursorMoveAt).TotalMilliseconds;
            float t = EaseOutCubic(elapsed / 260f);
            cursorPos = new PointF(
                cursorStart.Value.X + (cursorTarget.Value.X - cursorStart.Value.X) * t,
                cursorStart.Value.Y + (cursorTarget.Value.Y - cursorStart.Value.Y) * t);
            if (elapsed >= 300f) cursorStart = null;
        }
        if (ripplePos.HasValue && (now - rippleAt).TotalMilliseconds >= 750.0) {
            ripplePos = null;
        }
        UpdateTimerInterval(now);
        RenderFrame();
    }

    private static GraphicsPath RoundedRect(RectangleF r, float radius) {
        var path = new GraphicsPath();
        float d = Math.Min(radius * 2f, Math.Min(r.Width, r.Height));
        if (d <= 0.5f) { path.AddRectangle(r); return path; }
        path.AddArc(r.X, r.Y, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    private void RenderFrame() {
        if (!overlayVisible || !IsHandleCreated) return;
        int w = screenRect.Width, h = screenRect.Height;
        if (w <= 0 || h <= 0) return;

        var now = DateTime.UtcNow;
        float enterT = Clamp01((float)(now - shownAt).TotalMilliseconds / 240f);
        float enterEase = EaseOutCubic(enterT);
        float enterSlide = (1f - EaseOutBack(enterT)) * -12f;
        byte masterAlpha = (byte)Math.Max(1, Math.Min(255, (int)Math.Round(enterEase * 255f)));

        Color accent = status == "waiting"
            ? (darkTheme ? Color.FromArgb(239, 180, 94) : Color.FromArgb(184, 107, 17))
            : status == "completed"
            ? (darkTheme ? Color.FromArgb(104, 196, 147) : Color.FromArgb(24, 121, 78))
            : (status == "failed" || status == "cancelled")
            ? (darkTheme ? Color.FromArgb(255, 143, 156) : Color.FromArgb(194, 45, 61))
            : (darkTheme ? Color.FromArgb(111, 152, 238) : Color.FromArgb(50, 95, 194));
        Color accentBright = status == "waiting"
            ? (darkTheme ? Color.FromArgb(252, 212, 138) : Color.FromArgb(224, 138, 28))
            : status == "completed"
            ? (darkTheme ? Color.FromArgb(142, 224, 178) : Color.FromArgb(42, 158, 106))
            : (status == "failed" || status == "cancelled")
            ? (darkTheme ? Color.FromArgb(255, 176, 186) : Color.FromArgb(226, 72, 88))
            : (darkTheme ? Color.FromArgb(142, 178, 255) : Color.FromArgb(77, 107, 254));
        Color warnAccent = darkTheme ? Color.FromArgb(239, 180, 94) : Color.FromArgb(184, 107, 17);
        Color warnInk = darkTheme ? Color.FromArgb(245, 200, 126) : Color.FromArgb(148, 84, 14);
        Color completedColor = darkTheme ? Color.FromArgb(104, 196, 147) : Color.FromArgb(24, 121, 78);
        Color completedBright = darkTheme ? Color.FromArgb(142, 224, 178) : Color.FromArgb(42, 158, 106);

        bool isActiveStatus = (status == "running" || status == "waiting");
        bool isForeground = isActiveStatus && !string.IsNullOrEmpty(foregroundNotice);

        Color pillTop = isForeground
            ? (darkTheme ? Color.FromArgb(246, 36, 31, 24) : Color.FromArgb(250, 255, 252, 245))
            : (darkTheme ? Color.FromArgb(245, 28, 32, 42) : Color.FromArgb(248, 255, 255, 255));
        Color pillBot = isForeground
            ? (darkTheme ? Color.FromArgb(243, 25, 22, 18) : Color.FromArgb(246, 254, 246, 232))
            : (darkTheme ? Color.FromArgb(242, 20, 23, 30) : Color.FromArgb(244, 245, 249, 255));
        Color pillBg = pillTop;
        Color ink = darkTheme ? Color.FromArgb(238, 241, 247) : Color.FromArgb(20, 23, 31);
        Color muted = darkTheme ? Color.FromArgb(164, 173, 188) : Color.FromArgb(82, 91, 108);
        Color pillBorder = isForeground
            ? Color.FromArgb(darkTheme ? 168 : 138, warnAccent)
            : Color.FromArgb(darkTheme ? 132 : 104, accent);
        Color sheenColor = isForeground ? warnAccent : accent;
        Color specular = darkTheme ? Color.FromArgb(26, 255, 255, 255) : Color.FromArgb(215, 255, 255, 255);
        double t = (now.Ticks / 10000000.0);
        float pulse = (float)(0.5 + 0.5 * Math.Sin(t * 4.0));

        using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(bmp)) {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.Clear(Color.Transparent);

            int ox = screenRect.X, oy = screenRect.Y;

            // 1. Target application window highlight frame with precision viewfinder corners
            if (displayBounds.HasValue) {
                var b = displayBounds.Value;
                var local = new RectangleF(b.X - ox + 2, b.Y - oy + 2, Math.Max(20, b.Width - 4), Math.Max(20, b.Height - 4));
                using (var glowPath = RoundedRect(new RectangleF(local.X - 3, local.Y - 3, local.Width + 6, local.Height + 6), 12f))
                using (var glowPen = new Pen(Color.FromArgb((int)(42 + pulse * 34), accent), 6f)) {
                    g.DrawPath(glowPen, glowPath);
                }
                using (var borderPath = RoundedRect(local, 10f))
                using (var borderPen = new Pen(Color.FromArgb((int)(168 + pulse * 52), accent), 2f)) {
                    g.DrawPath(borderPen, borderPath);
                }
                float cl = Math.Min(18f, Math.Min(local.Width, local.Height) * 0.22f);
                using (var cornerPen = new Pen(Color.FromArgb(245, accentBright), 3.2f) { StartCap = LineCap.Round, EndCap = LineCap.Round }) {
                    g.DrawLine(cornerPen, local.Left, local.Top + cl, local.Left, local.Top + 2f);
                    g.DrawLine(cornerPen, local.Left + 2f, local.Top, local.Left + cl, local.Top);
                    g.DrawLine(cornerPen, local.Right - cl, local.Top, local.Right - 2f, local.Top);
                    g.DrawLine(cornerPen, local.Right, local.Top + 2f, local.Right, local.Top + cl);
                    g.DrawLine(cornerPen, local.Left, local.Bottom - cl, local.Left, local.Bottom - 2f);
                    g.DrawLine(cornerPen, local.Left + 2f, local.Bottom, local.Left + cl, local.Bottom);
                    g.DrawLine(cornerPen, local.Right - cl, local.Bottom, local.Right - 2f, local.Bottom);
                    g.DrawLine(cornerPen, local.Right, local.Bottom - 2f, local.Right, local.Bottom - cl);
                }
            }

            // 2. Animated marching dashed drag trajectory line
            if (dragFrom.HasValue && dragTo.HasValue) {
                var p1 = new PointF(dragFrom.Value.X - ox, dragFrom.Value.Y - oy);
                var p2 = new PointF(dragTo.Value.X - ox, dragTo.Value.Y - oy);
                using (var pen = new Pen(Color.FromArgb(225, accent), 2.6f)) {
                    pen.DashPattern = new[] { 4f, 2.5f };
                    pen.DashOffset = (float)(-(t * 14.0) % 6.5);
                    pen.EndCap = LineCap.ArrowAnchor;
                    pen.StartCap = LineCap.RoundAnchor;
                    g.DrawLine(pen, p1, p2);
                }
                using (var brush = new SolidBrush(Color.FromArgb(210, accent))) {
                    g.FillEllipse(brush, p1.X - 4.5f, p1.Y - 4.5f, 9f, 9f);
                }
            }

            // 3. Dual concentric click ripples with EaseOutCubic
            float cursorScale = 1f;
            if (ripplePos.HasValue) {
                float elapsed = (float)(now - rippleAt).TotalMilliseconds;
                if (elapsed >= 0f && elapsed < 240f) {
                    float pt = elapsed / 240f;
                    cursorScale = 1f - 0.16f * (float)Math.Sin(pt * Math.PI);
                }
                for (int ringIdx = 0; ringIdx < 2; ringIdx++) {
                    float re = elapsed - ringIdx * 95f;
                    if (re >= 0f && re < 620f) {
                        float progress = EaseOutCubic(re / 620f);
                        float radius = 7f + progress * (ringIdx == 0 ? 30f : 22f);
                        int alpha = (int)((1f - progress) * (ringIdx == 0 ? 220 : 170));
                        float rx = ripplePos.Value.X - ox, ry = ripplePos.Value.Y - oy;
                        if (ringIdx == 0) {
                            using (var fill = new SolidBrush(Color.FromArgb(alpha / 3, accent))) {
                                g.FillEllipse(fill, rx - radius, ry - radius, radius * 2f, radius * 2f);
                            }
                        }
                        using (var pen = new Pen(Color.FromArgb(alpha, accent), ringIdx == 0 ? 2.2f : 1.5f)) {
                            g.DrawEllipse(pen, rx - radius, ry - radius, radius * 2f, radius * 2f);
                        }
                    }
                }
            }

            // 4. Virtual desktop cursor with spring click-squish
            if (cursorPos.HasValue) {
                float cx = cursorPos.Value.X - ox, cy = cursorPos.Value.Y - oy;
                g.TranslateTransform(cx, cy);
                g.ScaleTransform(cursorScale, cursorScale);
                var pts = new[] {
                    new PointF(0f, 0f),
                    new PointF(15f, 8.5f),
                    new PointF(8.5f, 10.5f),
                    new PointF(5.5f, 17.5f),
                };
                using (var shadow = new SolidBrush(Color.FromArgb(65, 0, 0, 0))) {
                    g.TranslateTransform(1.5f, 2f);
                    g.FillPolygon(shadow, pts);
                    g.TranslateTransform(-1.5f, -2f);
                }
                using (var fill = new SolidBrush(accent))
                using (var stroke = new Pen(Color.White, 1.8f) { LineJoin = LineJoin.Round }) {
                    g.FillPolygon(fill, pts);
                    g.DrawPolygon(stroke, pts);
                }
                using (var tagFont = new Font("Segoe UI", 8.5f, FontStyle.Bold, GraphicsUnit.Point)) {
                    var tagRect = new RectangleF(12f, 12f, 34f, 18f);
                    using (var tagPath = RoundedRect(tagRect, 9f))
                    using (var tagBrush = new SolidBrush(accent))
                    using (var white = new SolidBrush(Color.White)) {
                        g.FillPath(tagBrush, tagPath);
                        g.DrawString("DSH", tagFont, white, tagRect.X + 4.5f, tagRect.Y + 2f);
                    }
                }
                g.ResetTransform();
            }

            // 5. Floating key / scroll badge
            if (!string.IsNullOrEmpty(badgeText)) {
                using (var bf = new Font("Microsoft YaHei UI", 9f, FontStyle.Regular, GraphicsUnit.Point))
                using (var bsf = new StringFormat(StringFormat.GenericTypographic)) {
                    bsf.FormatFlags |= StringFormatFlags.NoWrap;
                    bsf.Trimming = StringTrimming.EllipsisCharacter;
                    bsf.LineAlignment = StringAlignment.Center;
                    var sz = g.MeasureString(badgeText, bf, int.MaxValue, bsf);
                    float bw = Math.Min(280f, sz.Width + 22f), bh = 28f;
                    float bx = cursorPos.HasValue ? (cursorPos.Value.X - ox + 16f)
                        : displayBounds.HasValue ? (displayBounds.Value.X - ox + (displayBounds.Value.Width - bw) / 2f)
                        : (w - bw) / 2f;
                    float by = cursorPos.HasValue ? (cursorPos.Value.Y - oy + 34f)
                        : displayBounds.HasValue ? (displayBounds.Value.Bottom - oy - 48f)
                        : (h - 72f);
                    bx = Math.Max(12f, Math.Min(w - bw - 12f, bx));
                    by = Math.Max(64f, Math.Min(h - bh - 12f, by));
                    var rect = new RectangleF(bx, by, bw, bh);
                    using (var path = RoundedRect(rect, 14f))
                    using (var bg = new SolidBrush(pillBg))
                    using (var border = new Pen(pillBorder, 1f))
                    using (var fg = new SolidBrush(ink)) {
                        g.FillPath(bg, path);
                        g.DrawPath(border, path);
                        var textRect = new RectangleF(bx + 10f, by, bw - 20f, bh);
                        g.DrawString(badgeText, bf, fg, textRect, bsf);
                    }
                }
            }

            // 6. Action-First Dot-Matrix Instrument status pill (3x3 LED emblem + 2-tier typography + 20-LED rail)
            using (var boldFont = new Font("Microsoft YaHei UI", 9.5f, FontStyle.Bold, GraphicsUnit.Point))
            using (var regFont = new Font("Microsoft YaHei UI", 8.5f, FontStyle.Regular, GraphicsUnit.Point))
            using (var smallFont = new Font("Segoe UI", 8f, FontStyle.Bold, GraphicsUnit.Point))
            using (var tagFont = new Font("Microsoft YaHei UI", 7.8f, FontStyle.Bold, GraphicsUnit.Point))
            using (var sf = new StringFormat(StringFormat.GenericTypographic)) {
                sf.FormatFlags |= StringFormatFlags.NoWrap;
                sf.Trimming = StringTrimming.EllipsisCharacter;
                sf.LineAlignment = StringAlignment.Center;

                string line1Action = string.IsNullOrEmpty(actionLabel) ? "正在操控应用" : actionLabel;
                string appPart = string.IsNullOrEmpty(appLabel) ? "DoYourWeb" : appLabel;
                string guidance;
                if (isForeground) {
                    guidance = foregroundNotice.Trim();
                    if (guidance.StartsWith("前台操控中 · ")) guidance = guidance.Substring("前台操控中 · ".Length);
                    else if (guidance.StartsWith("前台操控中·")) guidance = guidance.Substring("前台操控中·".Length);
                    if (string.IsNullOrEmpty(guidance)) guidance = "请勿切换或遮挡此窗口";
                } else if (status == "completed") {
                    guidance = "已完成";
                } else if (status == "cancelled") {
                    guidance = "已停止";
                } else if (status == "failed") {
                    guidance = "操作未完成";
                } else {
                    guidance = "后台操控";
                }
                string line2Text = appPart + " · " + guidance;

                string fgTagText = "保持前台";
                var sAction = g.MeasureString(line1Action, boldFont, int.MaxValue, sf);
                var sLine2 = g.MeasureString(line2Text, regFont, int.MaxValue, sf);
                var sStep = string.IsNullOrEmpty(stepText) ? SizeF.Empty : g.MeasureString(stepText, smallFont, int.MaxValue, sf);
                var sFgTag = isForeground ? g.MeasureString(fgTagText, tagFont, int.MaxValue, sf) : SizeF.Empty;

                float padL = 11f, padR = 14f, emblemSize = 30f, gap = 10f, badgeGap = 6f;
                float stepChipW = string.IsNullOrEmpty(stepText) ? 0f : (sStep.Width + 12f);
                float fgChipW = isForeground ? (sFgTag.Width + 12f) : 0f;
                float chipsTotalW = (stepChipW > 0f ? stepChipW + badgeGap : 0f) + (fgChipW > 0f ? fgChipW + badgeGap : 0f);
                float topRowW = sAction.Width + 4f + chipsTotalW;
                float textBlockW = Math.Max(topRowW, sLine2.Width + 4f);
                float maxPillW = Math.Min(w - 24f, 460f);
                float pillW = padL + emblemSize + gap + textBlockW + padR;
                pillW = Math.Min(maxPillW, Math.Max(236f, pillW));
                float pillH = 52f;
                float pillX = displayBounds.HasValue
                    ? (displayBounds.Value.X - ox + (displayBounds.Value.Width - pillW) / 2f)
                    : (w - pillW) / 2f;
                float pillY = (displayBounds.HasValue ? (displayBounds.Value.Y - oy + 10f) : 16f) + enterSlide;
                pillX = Math.Max(12f, Math.Min(w - pillW - 12f, pillX));
                pillY = Math.Max(8f, Math.Min(h - pillH - 12f, pillY));

                var pillRect = new RectangleF(pillX, pillY, pillW, pillH);
                using (var shadowFar = RoundedRect(new RectangleF(pillX - 1f, pillY + 5f, pillW + 2f, pillH), 16f))
                using (var shadowFarBrush = new SolidBrush(Color.FromArgb(darkTheme ? 105 : 32, 10, 16, 32))) {
                    g.FillPath(shadowFarBrush, shadowFar);
                }
                using (var shadowNear = RoundedRect(new RectangleF(pillX, pillY + 2f, pillW, pillH), 16f))
                using (var shadowNearBrush = new SolidBrush(Color.FromArgb(darkTheme ? 90 : 26, 15, 23, 42))) {
                    g.FillPath(shadowNearBrush, shadowNear);
                }
                using (var pillPath = RoundedRect(pillRect, 16f)) {
                    using (var bgBrush = new LinearGradientBrush(pillRect, pillTop, pillBot, 90f)) {
                        g.FillPath(bgBrush, pillPath);
                    }
                    var gState = g.Save();
                    g.SetClip(pillPath);

                    // Subtle top ambient sheen (amber-tinted when foreground guard is active)
                    var sheenRect = new RectangleF(pillX, pillY, pillW, 24f);
                    using (var sheenBrush = new LinearGradientBrush(sheenRect, Color.FromArgb(darkTheme ? (isForeground ? 42 : 30) : (isForeground ? 30 : 22), sheenColor), Color.FromArgb(0, sheenColor), 90f)) {
                        g.FillRectangle(sheenBrush, sheenRect);
                    }
                    using (var specPen = new Pen(specular, 1f)) {
                        g.DrawLine(specPen, pillX + 10f, pillY + 1f, pillRect.Right - 10f, pillY + 1f);
                    }

                    // 20-LED micro dot-matrix rail along bottom interior of the pill
                    const int ledCount = 20;
                    float railInset = 14f;
                    float railLeft = pillX + railInset;
                    float railRight = pillRect.Right - railInset;
                    float railSpan = Math.Max(40f, railRight - railLeft);
                    float ledStep = railSpan / (ledCount - 1);
                    float railCenterY = pillRect.Bottom - 6.5f;
                    float ledDiam = 2.8f;

                    Color railColor = status == "completed" ? completedColor : accent;
                    Color railBright = status == "completed" ? completedBright : accentBright;
                    Color ledOffColor = Color.FromArgb(darkTheme ? 42 : 30, railColor);
                    long scanStep = now.Ticks / 2200000L; // ~220ms per step
                    int scanHead = (int)(scanStep % (ledCount + 4));
                    int litCount = targetProgress >= 0f ? (int)Math.Round(Clamp01(displayProgress) * ledCount) : 0;
                    if (targetProgress > 0f && litCount < 1) litCount = 1;

                    using (var offBrush = new SolidBrush(ledOffColor)) {
                        for (int i = 0; i < ledCount; i++) {
                            float lx = railLeft + i * ledStep;
                            float intensity = 0f;
                            bool isLead = false;
                            if (status == "completed") {
                                intensity = 0.92f;
                            } else if (targetProgress >= 0f) {
                                if (i < litCount - 1) {
                                    intensity = 0.78f;
                                } else if (i == litCount - 1) {
                                    intensity = 1.0f;
                                    isLead = true;
                                }
                            } else if (isActiveStatus) {
                                int behind = scanHead - i;
                                if (behind == 0) { intensity = 1.0f; isLead = true; }
                                else if (behind == 1) intensity = 0.72f;
                                else if (behind == 2) intensity = 0.44f;
                                else if (behind == 3) intensity = 0.24f;
                            } else {
                                intensity = 0.24f;
                            }

                            if (intensity <= 0.01f) {
                                g.FillEllipse(offBrush, lx - ledDiam * 0.5f, railCenterY - ledDiam * 0.5f, ledDiam, ledDiam);
                            } else {
                                if (isLead) {
                                    float haloD = ledDiam + 2.6f;
                                    using (var halo = new SolidBrush(Color.FromArgb(darkTheme ? 92 : 68, railBright))) {
                                        g.FillEllipse(halo, lx - haloD * 0.5f, railCenterY - haloD * 0.5f, haloD, haloD);
                                    }
                                }
                                float d = isLead ? (ledDiam + 0.5f) : ledDiam;
                                Color cLed = isLead ? railBright : railColor;
                                int aLed = (int)Math.Min(255, Math.Round(45 + intensity * 210));
                                using (var ledBrush = new SolidBrush(Color.FromArgb(aLed, cLed))) {
                                    g.FillEllipse(ledBrush, lx - d * 0.5f, railCenterY - d * 0.5f, d, d);
                                }
                            }
                        }
                    }

                    g.Restore(gState);

                    using (var borderPen = new Pen(pillBorder, 1.15f)) {
                        g.DrawPath(borderPen, pillPath);
                    }
                }

                // Left 3x3 Dot-Matrix instrument emblem inside 30x30 rounded-9px bezel
                float ex = pillX + padL;
                float ey = pillY + (pillH - 9f - emblemSize) / 2f;
                var emblemRect = new RectangleF(ex, ey, emblemSize, emblemSize);
                Color dotColor = pattern == "waiting" ? warnAccent
                    : pattern == "completed" ? completedColor
                    : pattern == "failed" ? (darkTheme ? Color.FromArgb(255, 143, 156) : Color.FromArgb(194, 45, 61))
                    : accent;
                Color dotBright = pattern == "waiting" ? (darkTheme ? Color.FromArgb(252, 212, 138) : Color.FromArgb(224, 138, 28))
                    : pattern == "completed" ? completedBright
                    : pattern == "failed" ? (darkTheme ? Color.FromArgb(255, 176, 186) : Color.FromArgb(226, 72, 88))
                    : accentBright;
                Color bezelBg = darkTheme
                    ? Color.FromArgb(238, 16, 19, 27)
                    : (isForeground || pattern == "waiting" ? Color.FromArgb(246, 250, 242, 228) : Color.FromArgb(246, 238, 243, 252));
                Color bezelBorder = Color.FromArgb(darkTheme ? 82 : 66, dotColor);

                using (var emblemPath = RoundedRect(emblemRect, 9f))
                using (var bezelBrush = new SolidBrush(bezelBg))
                using (var bezelPen = new Pen(bezelBorder, 1f)) {
                    g.FillPath(bezelBrush, emblemPath);
                    g.DrawPath(bezelPen, emblemPath);
                }

                long matrixStep = now.Ticks / 3200000L; // ~320ms step cadence
                float gridStart = 8f;
                float gridPitch = 7f;
                float dotDiam = 4.4f;
                float dotDimDiam = 3.8f;
                using (var dimBrush = new SolidBrush(Color.FromArgb(darkTheme ? 44 : 34, dotColor))) {
                    for (int row = 0; row < 3; row++) {
                        for (int col = 0; col < 3; col++) {
                            float cxDot = ex + gridStart + col * gridPitch;
                            float cyDot = ey + gridStart + row * gridPitch;
                            float intensity = GetMatrixDotIntensity(pattern, row, col, matrixStep);
                            if (intensity <= 0.2f) {
                                g.FillEllipse(dimBrush, cxDot - dotDimDiam * 0.5f, cyDot - dotDimDiam * 0.5f, dotDimDiam, dotDimDiam);
                            } else {
                                if (intensity >= 0.8f) {
                                    float haloD = dotDiam + 2.4f;
                                    using (var haloBrush = new SolidBrush(Color.FromArgb((int)(intensity * (darkTheme ? 76 : 52)), dotBright))) {
                                        g.FillEllipse(haloBrush, cxDot - haloD * 0.5f, cyDot - haloD * 0.5f, haloD, haloD);
                                    }
                                }
                                int dotAlpha = (int)Math.Min(255, Math.Round(55 + intensity * 200));
                                Color cDot = intensity >= 0.85f ? dotBright : dotColor;
                                using (var dotBrush = new SolidBrush(Color.FromArgb(dotAlpha, cDot))) {
                                    g.FillEllipse(dotBrush, cxDot - dotDiam * 0.5f, cyDot - dotDiam * 0.5f, dotDiam, dotDiam);
                                }
                            }
                        }
                    }
                }

                // Two-tier Action-First typography inside explicit RectangleF bounds
                float tx = ex + emblemSize + gap;
                float contentRight = pillRect.Right - padR;
                float contentW = Math.Max(40f, contentRight - tx);
                float topRowY = pillY + 6.5f;
                float topRowH = 17.5f;
                float botRowY = pillY + 24.5f;
                float botRowH = 15.5f;

                using (var fg = new SolidBrush(ink))
                using (var mg = new SolidBrush(isForeground ? warnInk : muted)) {
                    float cursorR = contentRight;

                    // Inline amber "保持前台" pill on Line 1 (active running/waiting foreground only)
                    if (isForeground && cursorR - fgChipW > tx + 48f) {
                        var fgRect = new RectangleF(cursorR - fgChipW, topRowY + 0.5f, fgChipW, 16.5f);
                        using (var fgPath = RoundedRect(fgRect, 8.25f))
                        using (var fgBg = new SolidBrush(Color.FromArgb(darkTheme ? 56 : 36, warnAccent)))
                        using (var fgPen = new Pen(Color.FromArgb(darkTheme ? 128 : 96, warnAccent), 1f))
                        using (var fgBrush = new SolidBrush(warnInk)) {
                            g.FillPath(fgBg, fgPath);
                            g.DrawPath(fgPen, fgPath);
                            var fgTextRect = new RectangleF(fgRect.X + 6f, fgRect.Y, fgRect.Width - 12f, fgRect.Height);
                            g.DrawString(fgTagText, tagFont, fgBrush, fgTextRect, sf);
                        }
                        cursorR = fgRect.X - badgeGap;
                    }

                    // Compact step chip (e.g. "2/4") on Line 1
                    if (!string.IsNullOrEmpty(stepText) && cursorR - stepChipW > tx + 48f) {
                        var chipRect = new RectangleF(cursorR - stepChipW, topRowY + 0.5f, stepChipW, 16.5f);
                        using (var chipPath = RoundedRect(chipRect, 8.25f))
                        using (var chipBg = new SolidBrush(Color.FromArgb(darkTheme ? 46 : 24, accent)))
                        using (var chipPen = new Pen(Color.FromArgb(darkTheme ? 86 : 62, accent), 1f))
                        using (var chipFg = new SolidBrush(accent)) {
                            g.FillPath(chipBg, chipPath);
                            g.DrawPath(chipPen, chipPath);
                            var chipTextRect = new RectangleF(chipRect.X + 6f, chipRect.Y, chipRect.Width - 12f, chipRect.Height);
                            g.DrawString(stepText, smallFont, chipFg, chipTextRect, sf);
                        }
                        cursorR = chipRect.X - badgeGap;
                    }

                    var actionRect = new RectangleF(tx, topRowY, Math.Max(36f, cursorR - tx), topRowH);
                    g.DrawString(line1Action, boldFont, fg, actionRect, sf);

                    var line2Rect = new RectangleF(tx, botRowY, contentW, botRowH);
                    g.DrawString(line2Text, regFont, mg, line2Rect, sf);
                }
            }

            IntPtr screenDc = GetDC(IntPtr.Zero);
            IntPtr memDc = CreateCompatibleDC(screenDc);
            IntPtr hBitmap = IntPtr.Zero;
            IntPtr oldBitmap = IntPtr.Zero;
            try {
                hBitmap = bmp.GetHbitmap(Color.FromArgb(0));
                oldBitmap = SelectObject(memDc, hBitmap);
                var size = new SIZE { cx = w, cy = h };
                var src = new POINT { x = 0, y = 0 };
                var dst = new POINT { x = screenRect.X, y = screenRect.Y };
                var blend = new BLENDFUNCTION { BlendOp = AC_SRC_OVER, BlendFlags = 0, SourceConstantAlpha = masterAlpha, AlphaFormat = AC_SRC_ALPHA };
                UpdateLayeredWindow(Handle, screenDc, ref dst, ref size, memDc, ref src, 0, ref blend, ULW_ALPHA);
            } finally {
                ReleaseDC(IntPtr.Zero, screenDc);
                if (hBitmap != IntPtr.Zero) {
                    SelectObject(memDc, oldBitmap);
                    DeleteObject(hBitmap);
                }
                DeleteDC(memDc);
            }
        }
    }
}
'@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Windows.Forms, System.Drawing, System.Web.Extensions
$form = New-Object DshDesktopOverlayForm
[void]$form.Handle
$form.StartReader()
[System.Windows.Forms.Application]::Run($form)
`;

const bootstrap = String.raw`[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$first=[Console]::ReadLine()
if($first){& ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($first))))}`;

export class DesktopOverlay {
  constructor({ enabled = true } = {}) {
    this.enabled = enabled && process.platform === "win32" && process.env.DSH_DISABLE_DESKTOP_OVERLAY !== "1";
    this.child = undefined;
    this.waiters = [];
    this.closed = false;
  }

  ensureStarted() {
    if (!this.enabled || this.closed) return false;
    if (this.child && !this.child.killed && this.child.exitCode === null) return true;
    try {
      const child = spawn("powershell.exe", [
        "-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand",
        Buffer.from(bootstrap, "utf16le").toString("base64"),
      ], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
      child.stdin.write(`${Buffer.from(overlayScript, "utf8").toString("base64")}\n`);
      this.child = child;
      child.unref();
      child.stdin.unref();
      child.stdout.unref();
      createInterface({ input: child.stdout }).on("line", line => {
        const waiter = this.waiters.shift();
        waiter?.(line);
      });
      const cleanup = () => {
        if (this.child === child) this.child = undefined;
        while (this.waiters.length) this.waiters.shift()?.();
      };
      child.once("error", cleanup);
      child.once("exit", cleanup);
      child.stdin.on("error", cleanup);
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  send(payload) {
    if (!this.ensureStarted()) return false;
    try {
      this.child.stdin.write(`${JSON.stringify(payload)}\n`);
      return true;
    } catch {
      return false;
    }
  }

  show(state = {}) {
    if (!this.enabled || this.closed) return;
    this.send({ type: "show", ...state });
  }

  async hide(sync = false) {
    if (!this.enabled || this.closed || !this.child) return;
    if (!sync) {
      this.send({ type: "hide" });
      return;
    }
    await new Promise(resolve => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(done);
        if (idx >= 0) this.waiters.splice(idx, 1);
        resolve();
      }, 250);
      const done = () => { clearTimeout(timer); resolve(); };
      this.waiters.push(done);
      if (!this.send({ type: "hide", sync: true })) done();
    });
  }

  close() {
    this.closed = true;
    if (!this.child) return;
    const child = this.child;
    this.child = undefined;
    try { child.stdin.write(`${JSON.stringify({ type: "quit" })}\n`); } catch {}
    try { child.stdin.end(); } catch {}
    const killTimer = setTimeout(() => { try { child.kill(); } catch {} }, 400);
    killTimer.unref();
    while (this.waiters.length) this.waiters.shift()?.();
  }
}

export const noopDesktopOverlay = {
  show() {},
  async hide() {},
  close() {},
};
