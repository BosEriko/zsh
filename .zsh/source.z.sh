# ================================================================================= [Source] ===== #

MODULE_PRIORITY=(directory git notes agent)

for folder in initializers modules programming; do
  base=~/.files/$folder
  [[ -d $base ]] || continue

  if [[ $folder == modules ]]; then
    for module in "${MODULE_PRIORITY[@]}"; do
      [[ -d "$base/$module" ]] && setup "$base/$module"
    done
  fi

  for dir in $base/*(N/); do
    if [[ $folder == modules ]] && (( ${MODULE_PRIORITY[(Ie)${dir:t}]} )); then
      continue
    fi
    setup "$dir"
  done
done
