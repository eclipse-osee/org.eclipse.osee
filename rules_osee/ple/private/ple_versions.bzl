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

# Matches .github/workflows/rust_release.yml archive naming and internal layout.
# Use static-pie musl on Linux to avoid host GLIBC version coupling.
PLE_PLATFORM_SPECS = {
    "linux_amd64": ("x86_64-unknown-linux-musl", "tar.gz", "target/prod/ple"),
    "windows_amd64": ("x86_64-pc-windows-msvc", "zip", "ple"),
    "windows_arm64": ("aarch64-pc-windows-msvc", "zip", "ple"),
    "darwin_arm64": ("aarch64-apple-darwin", "tar.gz", "target/prod/ple"),
}

# Verified GitHub release SHA-256 digests for published ple-v* releases.
PLE_RELEASE_SHA256S = {
    "1.1.15": {
        "linux_amd64": "833de18620aaa06986ca6ff6e9f9f8ca86122d716b6659cb12d3d86aa39b8f68",
        "windows_amd64": "f16b1658393b6926cc2d6ea1717f2bd8da964ee13f2d5c0f9a6db46725e28b48",
        "windows_arm64": "5fd0faabc429dc0658f28f445888ac3e7f0f7d0997d2d4e654fad31b5a016884",
        "darwin_arm64": "ca3d5bd751e8983c9be4ed6f2fa6e967b2c115ac23a169eba52ca68c30ab2afc",
    },
    "1.1.14": {
        "linux_amd64": "d820e45025b1c9bdae12aa05166f363b7ac139b99d9b84674f2acd8e713bf438",
        "windows_amd64": "b7e1915be8f31e99de4c04dc90bcfb976d3326cc4a57acb6f05b9d556a69e9c3",
        "windows_arm64": "a4024732d8dcf19ed3de597d2d8f7fab3a8523af13b6ec6c4f2f997131d72dc6",
        "darwin_arm64": "bff6dc42703b36bc41137af9c5a9d13ce5bd5501ca58ebc9f57372d39488fc2e",
    },
    "1.1.13": {
        "linux_amd64": "c3edd4e55164f58766fb3bdc472f127a6f90d6587ce28733230d74b4045ef2fa",
        "windows_amd64": "34edb36e8bf547ceeeca7051fc963514122602d0dfe2f1d791656c67254f5d3f",
        "windows_arm64": "0c1994f95a976f9d28e308f7bb213428b5f31161bfa9b93163376495488ea22f",
        "darwin_arm64": "183eb3c287293b7dbc28784b0a340345ec225c590f6da5fc5d8cddc345bd70d8",
    },
}

# @unsorted-dict-items
# Map of "<version>-<platform>" -> (target_triple, version, ext, strip_prefix, sha256)
PLE_VERSIONS = {
    "%s-%s" % (version, platform): (
        PLE_PLATFORM_SPECS[platform][0],
        version,
        PLE_PLATFORM_SPECS[platform][1],
        PLE_PLATFORM_SPECS[platform][2],
        sha256,
    )
    for version, platform_digests in PLE_RELEASE_SHA256S.items()
    for platform, sha256 in platform_digests.items()
}

PLE_CAPABILITY_SETS = {
    version_platform: ["no_config"]
    for version_platform in PLE_VERSIONS.keys()
}

def normalize_ple_version(version):
    if not version:
        fail("ple_version must not be empty.")
    if version.startswith("ple-v"):
        normalized = version[len("ple-v"):]
    elif version.startswith("v"):
        normalized = version[len("v"):]
    elif "-v" in version:
        fail("Unsupported PLE release tag '%s'. Expected a version like '1.1.15' or a 'ple-v*' release tag." % version)
    else:
        normalized = version
    if not normalized:
        fail("Unsupported PLE release tag '%s'. Expected a version like '1.1.15' or a 'ple-v*' release tag." % version)
    return normalized
