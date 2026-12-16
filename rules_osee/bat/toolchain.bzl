#
# Copyright (c) 2024 Boeing
#
# This program and the accompanying materials are made
# available under the terms of the Eclipse Public License 2.0
# which is available at https://www.eclipse.org/legal/epl-2.0/
#
# SPDX-License-Identifier: EPL-2.0
#
# Contributors:
#     Boeing - initial API and implementation
#

load("@rules_osee//ple:toolchain.bzl", "PleInfo", "ple_toolchain")

BatInfo = PleInfo
bat_toolchain = ple_toolchain
