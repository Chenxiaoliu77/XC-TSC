#!/usr/bin/env bash
cd /d/XC-TSC || exit 9
git add -A
echo "===STAGED==="; git status --short
git commit -m "chore: 审查建议全量执行闭环——测试31→45 + 依赖CVE 19→0 + CI对齐node24/pnpm11" 2>&1 | tail -8
echo "COMMIT_EXIT=${PIPESTATUS[0]}"
git push origin main 2>&1 | tail -6
echo "PUSH_EXIT=${PIPESTATUS[0]}"
echo "===HEAD==="; git log --oneline -2
echo "===STATUS==="; git status --short