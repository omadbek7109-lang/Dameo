#!/bin/bash
# DAMEO: one script now installs the new boards, their Stars prices and the avatar page: shop-new.sh (see there).
set -euo pipefail
curl -fsS https://raw.githubusercontent.com/omadbek7109-lang/dameo/main/scripts/vps/shop-new.sh | bash
