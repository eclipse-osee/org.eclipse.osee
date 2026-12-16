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
load("@aspect_bazel_lib//lib:copy_to_directory.bzl", "copy_to_directory")

copy_to_directory(
    name = "flat_dir",
    srcs = glob(["flat/**"]),
    root_paths = [package_name() + "/flat"],
    visibility = ["//visibility:public"],
)

copy_to_directory(
    name = "nested_dir",
    srcs = glob(["nested/**"]),
    root_paths = [package_name() + "/nested"],
    visibility = ["//visibility:public"],
)
