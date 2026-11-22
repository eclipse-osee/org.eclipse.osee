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
load("@rules_osee//ple:apply_applicability.bzl", "apply_applicability")
load("@aspect_bazel_lib//lib:diff_test.bzl", "diff_test")

apply_applicability(
    name="processed_subhdrs",
    srcs=glob(["level3/**/*.h"]),
    applic_config = "@my_product_line//config_files:resolved_config"
    # applic_config = ":PRODUCT_A.json"
)

apply_applicability(
    name="processed_hdrs",
    srcs=glob(["*.h"]),
    applic_config = "@my_product_line//config_files:resolved_config"
    # applic_config = ":PRODUCT_A.json"
)

apply_applicability(
    name="processed_srcs",
    srcs=[":hello_world.c"],
    applic_config = "@my_product_line//config_files:resolved_config"
    # applic_config = ":PRODUCT_A.json"
)

cc_library(
    name="subheaders",
    hdrs=["//rules_osee_examples/c_compile_test/level1/level2:processed_subhdrs"]
)

cc_library(
    name="subheaders_from_top",
    hdrs=[":processed_subhdrs"]
)

cc_library(
    name="headers",
    hdrs=[":processed_hdrs"]
)

cc_library(
    name="test_nested",
    srcs=[":processed_srcs"],
    hdrs=["//rules_osee_examples/c_compile_test/level1/level2:processed_subhdrs",":headers"],
    includes = ["level1/level2"],
    deps=[":subheaders",":headers"],
    data=[
        "//rules_osee_examples/c_compile_test/level1/level2:processed_subhdrs",
        ":processed_hdrs"
    ]
)

cc_library(
    name="test_flat",
    srcs=[":processed_srcs"],
    hdrs=[":subheaders_from_top",":headers"],
    includes = ["level3/level4"],
    deps=[":subheaders_from_top",":headers"],
    data=[
        ":processed_subhdrs",
        ":processed_hdrs"
    ]
)

cc_test(
    name="flat_compile_test",
    srcs=["c_compile_test.c"],
    deps=[":test_flat"],
)

cc_test(
    name="nested_compile_test",
    srcs=["c_compile_test.c"],
    deps=[":test_nested"],
)

diff_test(
    name = "flat_srcs_diff_test",
    file1 = ":processed_srcs",
    file2 = "//rules_osee_examples/c_compile_test/__snapshot__:hello_world.c",
)

diff_test(
    name = "hdrs_diff_test",
    file1 = ":processed_hdrs",
    file2 = "//rules_osee_examples/c_compile_test/__snapshot__:test.h",
)

diff_test(
    name = "flat_subhdrs_diff_test",
    file1 = ":processed_subhdrs",
    file2 = "//rules_osee_examples/c_compile_test/__snapshot__:level3_level4_test2.h",
)

diff_test(
    name = "nested_subhdrs_diff_test",
    file1 = "//rules_osee_examples/c_compile_test/level1/level2:processed_subhdrs",
    file2 = "//rules_osee_examples/c_compile_test/__snapshot__:level1_level2_test2.h",
)

exports_files(["PRODUCT_A.json"])
