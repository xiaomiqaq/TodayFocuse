#!/usr/bin/env bash
# 打包脚本: kill electron → typecheck → build → 报告产物
# 用法:
#   bash scripts/pack.sh         # 完整 portable .exe(慢,NSIS 压缩)
#   bash scripts/pack.sh --fast  # 仅 unpacked 目录(快,调试用)
#   bash scripts/pack.sh --skip-check  # 跳过 typecheck

set -e
cd "$(dirname "$0")/.."

# Windows 上 Node 不在 PATH,统一加上
export PATH="/d/tools/NodeJS:$PATH"

MODE="portable"
SKIP_CHECK=0
for arg in "$@"; do
  case "$arg" in
    --fast) MODE="dir" ;;
    --skip-check) SKIP_CHECK=1 ;;
    *) echo "未知参数: $arg"; exit 1 ;;
  esac
done

echo "==> [1/4] 关闭运行中的 Electron / TodayFocuse(避免文件锁)"
cmd.exe //c "taskkill /F /IM electron.exe /T 2>nul; taskkill /F /IM TodayFocuse.exe /T 2>nul; exit 0" || true
# 给系统一点时间释放文件句柄
sleep 1

echo "==> [2/4] Typecheck"
if [ "$SKIP_CHECK" = "1" ]; then
  echo "    (跳过)"
else
  npm run typecheck
fi

echo "==> [3/4] 构建 ($MODE)"
if [ "$MODE" = "portable" ]; then
  npm run dist
else
  npm run dist:dir
fi

echo "==> [4/4] 产物"
if [ "$MODE" = "portable" ]; then
  EXE=$(ls -t dist/TodayFocuse-*-portable.exe 2>/dev/null | head -1)
  if [ -n "$EXE" ]; then
    SIZE=$(du -h "$EXE" | cut -f1)
    echo "    ✅ $EXE  ($SIZE)"
  fi
else
  echo "    ✅ dist/win-unpacked/TodayFocuse.exe"
fi

echo ""
echo "完成。"
