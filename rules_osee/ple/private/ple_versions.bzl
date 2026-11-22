#
# Copyright (c) 2026 Boeing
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

# @unsorted-dict-items
# Map of "<version>-<platform>" -> (target_triple, version, ext, strip_prefix, sha256)
PLE_VERSIONS = {
    "1.1.15-linux_amd64": (
        "x86_64-unknown-linux-gnu",
        "1.1.15",
        "tar.gz",
        "target/prod/ple",
        "efe581ec62a9e4f7604a9a3da6d11cd28a9d0fcb1dec1f9e97cbfd276d70b36b",
    ),
    "1.1.15-windows_amd64": (
        "x86_64-pc-windows-msvc",
        "1.1.15",
        "zip",
        "ple",
        "f16b1658393b6926cc2d6ea1717f2bd8da964ee13f2d5c0f9a6db46725e28b48",
    ),
    "1.1.15-windows_arm64": (
        "aarch64-pc-windows-msvc",
        "1.1.15",
        "zip",
        "ple",
        "5fd0faabc429dc0658f28f445888ac3e7f0f7d0997d2d4e654fad31b5a016884",
    ),
    "1.1.15-darwin_arm64": (
        "aarch64-apple-darwin",
        "1.1.15",
        "tar.gz",
        "target/prod/ple",
        "ca3d5bd751e8983c9be4ed6f2fa6e967b2c115ac23a169eba52ca68c30ab2afc",
    ),
}

PLE_CAPABILITY_SETS = {
    "1.1.15-linux_amd64": ["no_config"],
    "1.1.15-windows_amd64": ["no_config"],
    "1.1.15-windows_arm64": ["no_config"],
    "1.1.15-darwin_arm64": ["no_config"],
}
