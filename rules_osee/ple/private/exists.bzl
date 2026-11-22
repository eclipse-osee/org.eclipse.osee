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
load(":ple_versions.bzl", "PLE_VERSIONS")

def ple_exists_for_os(ple_version, os_name, ple_repositories):
    if not ple_repositories:
        ple_repositories = PLE_VERSIONS

    return "-".join([ple_version, os_name]) in ple_repositories.keys()

def assert_ple_exists_for_host(rctx):
    ple_version = rctx.attr.ple_version
    ple_repositories = rctx.attr.ple_repositories
    platform = rctx.attr.platform or repo_utils.platform(rctx)

    if not ple_exists_for_os(ple_version, platform, ple_repositories):
        fail(
            "No ple binary is available for {} at version {}.".format(platform, ple_version) +
            "\n    Supported built-in platforms are linux_amd64, windows_amd64, windows_arm64, and darwin_arm64.",
        )
