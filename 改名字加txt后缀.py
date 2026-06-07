import os

def add_txt_suffix_to_files(directory):
    """在目录中所有文件的文件名后追加 '.txt' 后缀"""
    # 检查目录是否存在
    if not os.path.isdir(directory):
        print(f"错误：'{directory}' 不是有效目录或不存在")
        return

    print(f"开始处理目录: {directory}\n")
    renamed_count = 0
    skipped_count = 0

    # 遍历目录中的所有条目
    for filename in os.listdir(directory):
        old_path = os.path.join(directory, filename)
        
        # 仅处理文件（跳过子目录）
        if not os.path.isfile(old_path):
            continue
            
        # 构建新文件名（原文件名 + ".txt"）
        new_filename = filename + ".txt"
        new_path = os.path.join(directory, new_filename)
        
        # 检查目标文件是否已存在（避免覆盖）
        if os.path.exists(new_path):
            print(f"跳过: '{filename}' -> 目标文件 '{new_filename}' 已存在")
            skipped_count += 1
            continue
            
        try:
            os.rename(old_path, new_path)
            print(f"已重命名: '{filename}' → '{new_filename}'")
            renamed_count += 1
        except Exception as e:
            print(f"重命名失败 '{filename}': {str(e)}")
            skipped_count += 1

    # 汇总结果
    print(f"\n操作完成！")
    print(f"成功重命名: {renamed_count} 个文件")
    if skipped_count > 0:
        print(f"跳过处理: {skipped_count} 个文件（已存在目标名或出错）")

if __name__ == "__main__":
    target_dir = r"D:\novelwebsitedeepseekfreeversionautorefuse\views - 副本"
    add_txt_suffix_to_files(target_dir)