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

load("@aspect_bazel_lib//lib:repo_utils.bzl", "repo_utils")
load(":ple_versions.bzl", "PLE_PLATFORM_SPECS", "PLE_VERSIONS", "normalize_ple_version")

def ple_exists_for_os(ple_version, os_name, ple_repositories):
    normalized = normalize_ple_version(ple_version)
    repositories = ple_repositories or PLE_VERSIONS
    return os_name in PLE_PLATFORM_SPECS or ("%s-%s" % (normalized, os_name)) in repositories

def assert_ple_exists_for_host(rctx):
    ple_version = normalize_ple_version(rctx.attr.ple_version)
    ple_repositories = rctx.attr.ple_repositories
    platform = rctx.attr.platform or repo_utils.platform(rctx)

    if not ple_exists_for_os(ple_version, platform, ple_repositories):
        fail(
            "No ple binary is available for {} at version {}.".format(platform, ple_version) +
            "\n    Supported built-in platforms are linux_amd64, windows_amd64, windows_arm64, and darwin_arm64.",
        )
